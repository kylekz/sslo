import { Database } from "@sslo/database/Database";
import {
  cards as cardTable,
  monthlyScores,
  players,
  plays,
  songStars,
} from "@sslo/database/schema";
import type { Difficulty } from "@sslo/database/types";
import { and, asc, desc, eq, gte, isNull, max, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Cards } from "../cards/Cards.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { SONG_COST } from "../economy/headphones.ts";
import { Wallet } from "../economy/Wallet.ts";
import { refuse } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { Mailbox } from "../mail/Mailbox.ts";
import { did } from "../missions/deeds.ts";
import { type Player, Players } from "../players/Players.ts";
import type { LiveSong } from "./liveSongs.ts";
import {
  countMissed,
  countNotes,
  highestScore,
  isAllPerfect,
  isFullCombo,
  type Judgements,
  noteCount,
  rhythmPointsFor,
  starsFor,
} from "./scoring.ts";

export type PlayResult = Judgements & { readonly score: number; readonly maxCombo: number };

/** Allows for a slow phone clock and the moment before the first note. */
const LENGTH_TOLERANCE = 0.9;

const RANKING_SIZE = 100;

type Play = typeof plays.$inferSelect;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const cards = yield* Cards;
  const wallet = yield* Wallet;
  const live = yield* LiveContent;
  const mailbox = yield* Mailbox;
  const accounts = yield* Players;

  const start = Effect.fn("Songs.start")(function* (
    player: Player,
    songCode: number,
    difficulty: Difficulty,
    isRehearsal: boolean,
  ) {
    const song = (yield* live.knownSongs).get(songCode);
    if (song === undefined) return yield* refuse(`song ${songCode} does not exist`);
    const refilled = yield* wallet.refillHeadphones(player.id);
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const equipped = (yield* cards.equipped(player.id)).filter(
      (card) => catalog.cards.get(card.cardCode)?.groupID === song.groupData,
    );
    const deck = equipped.map(({ id, cardCode, grade, level, score }) => ({
      cardId: id,
      cardCode,
      grade,
      level,
      score,
    }));
    const [play] = yield* db
      .insert(plays)
      .values({
        playerId: player.id,
        songCode,
        groupCode: song.groupData,
        difficulty,
        isRehearsal,
        deck,
        startedAt: now,
      })
      .returning({ id: plays.id })
      .pipe(Effect.orDie);
    if (play === undefined) return yield* Effect.die("insert returned nothing");
    yield* wallet.spend(refilled, "headphone", SONG_COST, `song:${play.id}`);
    return { id: play.id, startedAt: now };
  });

  /** The game does not sign results, so this is all that stops a made-up one. */
  const findFault = (play: Play, song: LiveSong, result: PlayResult, now: Date): string | null => {
    const seconds = (now.getTime() - play.startedAt.getTime()) / 1000;
    const needed = song.seconds * LENGTH_TOLERANCE;
    if (seconds < needed) return `finished ${needed}s of song in ${seconds}s`;
    if (countNotes(result) > noteCount(song, play.difficulty))
      return "more notes than the song has";
    const limit = highestScore(song, play.difficulty, play.deck, result);
    return result.score > limit ? `the score is above ${limit}` : null;
  };

  /** Diamonds for a cleared song. Only the first ones of a day pay, and each song and difficulty has one bonus. */
  const diamondsFor = Effect.fnUntraced(function* (
    playerId: number,
    time: DateTime.Zoned,
    isFirstThreeStars: boolean,
  ) {
    const { songRewards } = (yield* live.current).content;
    const clearedToday = yield* db.$count(
      plays,
      and(
        eq(plays.playerId, playerId),
        gte(plays.completedAt, KoreanTime.startOfDay(time)),
        eq(plays.isRehearsal, false),
        isNull(plays.rejection),
      ),
    );
    return (
      (clearedToday < songRewards.songsPerDay ? songRewards.diamonds : 0) +
      (isFirstThreeStars ? songRewards.threeStarBonus : 0)
    );
  }, Effect.orDie);

  const complete = Effect.fn("Songs.complete")(function* (
    player: Player,
    playId: number,
    result: PlayResult,
    leaderId: number,
  ) {
    const time = yield* KoreanTime.now;
    const now = DateTime.toDateUtc(time);
    const [play] = yield* db
      .select()
      .from(plays)
      .where(and(eq(plays.id, playId), eq(plays.playerId, player.id)))
      .pipe(Effect.orDie);
    const song = play && (yield* live.knownSongs).get(play.songCode);
    if (play === undefined || song === undefined) return yield* refuse("unknown play");
    // The client repeats the request if the first reply got lost. It needs the same answer, but earns nothing new
    if (play.completedAt !== null) return { play, isNew: false };

    const finish = Effect.fnUntraced(function* (
      outcome: Pick<Play, "rhythmPoints" | "leagueBonus" | "diamonds" | "rejection">,
    ) {
      const [finished = play] = yield* db
        .update(plays)
        .set({ completedAt: now, ...result, ...outcome })
        .where(eq(plays.id, playId))
        .returning()
        .pipe(Effect.orDie);
      return { play: finished, isNew: outcome.rejection === null && !play.isRehearsal };
    });

    const nothing = { rhythmPoints: 0, leagueBonus: 0, diamonds: 0 };
    const rejection = findFault(play, song, result, now);
    if (rejection !== null) {
      // Refusing it would restart the game, which is too harsh if one of our checks turns out to be wrong
      yield* Effect.logWarning("Ignored a result that is not possible", {
        player: player.id,
        play: playId,
        rejection,
      });
      return yield* finish({ ...nothing, rejection });
    }
    if (play.isRehearsal) return yield* finish({ ...nothing, rejection: null });

    const { songCode, difficulty, deck } = play;
    const stars = starsFor(song, difficulty, result);
    const [best] = yield* db
      .select({ stars: songStars.stars })
      .from(songStars)
      .where(
        and(
          eq(songStars.playerId, player.id),
          eq(songStars.songCode, songCode),
          eq(songStars.difficulty, difficulty),
        ),
      )
      .pipe(Effect.orDie);
    yield* db
      .insert(songStars)
      .values({
        playerId: player.id,
        songCode,
        difficulty,
        stars,
        isAllPerfect: isAllPerfect(song, difficulty, result),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [songStars.playerId, songStars.songCode, songStars.difficulty],
        set: {
          stars: sql`greatest(${songStars.stars}, excluded.stars)`,
          isAllPerfect: sql`${songStars.isAllPerfect} or excluded.is_all_perfect`,
          updatedAt: now,
        },
      })
      .pipe(Effect.orDie);
    const record = { score: result.score, difficulty, stars, deck, updatedAt: now };
    yield* db
      .insert(monthlyScores)
      .values({ playerId: player.id, songCode, month: KoreanTime.month(time), ...record })
      .onConflictDoUpdate({
        target: [monthlyScores.playerId, monthlyScores.songCode, monthlyScores.month],
        set: record,
        setWhere: sql`${monthlyScores.score} < excluded.score`,
      })
      .pipe(Effect.orDie);

    yield* did({
      kind: "song_cleared",
      songCode,
      groupCode: play.groupCode,
      difficulty,
      score: result.score,
      misses: countMissed(song, difficulty, result),
      goods: result.good,
      superPerfects: result.superPerfect,
      isFullCombo: isFullCombo(song, difficulty, result),
    });

    // Selling the card during the song leaves the player without a leader
    const leader = (yield* cards.equipped(player.id)).find((card) => card.id === leaderId);
    yield* accounts.update(player.id, { leaderCardId: leader?.id ?? null });

    const rhythmPoints = rhythmPointsFor(difficulty, result);
    const rate = catalog.leagueClasses.get(player.leagueClass)?.rate ?? 1;
    // Working in whole percent avoids losing a point to rounding
    const leagueBonus = Math.floor((rhythmPoints * (Math.round(rate * 100) - 100)) / 100);
    yield* wallet.grant(player.id, "rhythm_point", rhythmPoints + leagueBonus, `song:${play.id}`);
    const diamonds = yield* diamondsFor(player.id, time, stars === 3 && best?.stars !== 3);
    if (diamonds > 0) yield* mailbox.addSongReward(player.id, diamonds);
    return yield* finish({ rhythmPoints, leagueBonus, diamonds, rejection: null });
  });

  /** The best stars for each song and difficulty the player has finished. */
  const stars = Effect.fn("Songs.stars")((playerId: number) =>
    db.select().from(songStars).where(eq(songStars.playerId, playerId)).pipe(Effect.orDie),
  );

  /** The player's best score for each song, ever and in one month. */
  const bestScores = Effect.fn("Songs.bestScores")((playerId: number, month: number) =>
    db
      .select({
        songCode: monthlyScores.songCode,
        ever: max(monthlyScores.score),
        inMonth: sql<
          number | null
        >`max(${monthlyScores.score}) filter (where ${eq(monthlyScores.month, month)})`,
      })
      .from(monthlyScores)
      .where(eq(monthlyScores.playerId, playerId))
      .groupBy(monthlyScores.songCode)
      .pipe(Effect.orDie),
  );

  /** The player's best score for one song in each month. */
  const records = Effect.fn("Songs.records")((playerId: number, songCode: number) =>
    db
      .select()
      .from(monthlyScores)
      .where(and(eq(monthlyScores.playerId, playerId), eq(monthlyScores.songCode, songCode)))
      .pipe(Effect.orDie),
  );

  /** The hundred best players of a song, by their best score ever. */
  const ranking = Effect.fn("Songs.ranking")(function* (songCode: number) {
    const best = db
      .selectDistinctOn([monthlyScores.playerId])
      .from(monthlyScores)
      .where(eq(monthlyScores.songCode, songCode))
      .orderBy(monthlyScores.playerId, desc(monthlyScores.score), asc(monthlyScores.updatedAt))
      .as("best");
    return yield* db
      .select({
        player: players,
        leader: cardTable,
        score: best.score,
        updatedAt: best.updatedAt,
        deck: best.deck,
      })
      .from(best)
      .innerJoin(players, eq(players.id, best.playerId))
      .leftJoin(cardTable, eq(cardTable.id, players.leaderCardId))
      .orderBy(desc(best.score), asc(best.updatedAt), asc(best.playerId))
      .limit(RANKING_SIZE);
  }, Effect.orDie);

  return { start, complete, stars, bestScores, records, ranking };
});

export class Songs extends Context.Service<Songs, Effect.Success<typeof make>>()(
  "@sslo/server/songs/Songs",
) {
  static readonly layer = Layer.effect(Songs, make);
}
