import { and, eq, isNull, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Database } from "../db/Database.ts";
import { monthlyScores, players, plays, songStars } from "../db/schema.ts";
import { refill, SONG_COST } from "../economy/headphones.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";
import { countNotes, isAllPerfect, noteCount, rhythmPointsFor, starsFor, type Difficulty, type Judgements } from "./scoring.ts";

export type PlayResult = Judgements & { readonly score: number; readonly maxCombo: number };
export type UsedCard = { readonly c: number; readonly g: number; readonly l: number };

/** Allows for a slow phone clock and the moment before the first note. */
const LENGTH_TOLERANCE = 0.9;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { songs, songLengths } = yield* Catalog;
  const wallet = yield* Wallet;

  const refuse = (reason: string) => new GameError({ code: GameCode.Generic, reason });

  const start = Effect.fn("Songs.start")(function* (
    player: Player,
    songCode: number,
    difficulty: Difficulty,
    isRehearsal: boolean,
  ) {
    if (!songs.has(songCode)) return yield* refuse(`song ${songCode} does not exist`);
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const { gained, chargedAt } = refill(player, now);
    if (gained > 0) yield* wallet.grant(player.id, "headphone", gained, "refill");
    yield* db.update(players).set({ headphoneChargedAt: chargedAt }).where(eq(players.id, player.id)).pipe(Effect.orDie);

    const [play] = yield* db
      .insert(plays)
      .values({ playerId: player.id, songCode, difficulty, isRehearsal, startedAt: now })
      .returning({ id: plays.id })
      .pipe(Effect.orDie);
    if (play === undefined) return yield* Effect.die("insert returned nothing");
    const refilled = { ...player, headphoneFree: player.headphoneFree + gained };
    yield* wallet
      .spend(refilled, "headphone", SONG_COST, `song:${play.id}`)
      .pipe(Effect.catchTag("InsufficientFunds", () => refuse("no headphones left")));
    return { id: play.id, startedAt: now };
  });

  /** Checks a result against what the song allows. The game does not sign results, so this is all that stops a made-up one. */
  const validate = Effect.fnUntraced(function* (play: typeof plays.$inferSelect, result: PlayResult, now: Date) {
    const song = songs.get(play.songCode);
    if (song === undefined) return yield* Effect.die(`song ${play.songCode} left the catalogue`);
    const seconds = (now.getTime() - play.startedAt.getTime()) / 1000;
    const needed = (songLengths.get(play.songCode)?.seconds ?? 0) * LENGTH_TOLERANCE;
    if (seconds < needed) return yield* refuse(`finished ${needed}s of song in ${seconds}s`);
    if (countNotes(result) !== noteCount(song, play.difficulty)) return yield* refuse("wrong number of notes");
    if (result.maxCombo > countNotes(result) - result.miss) return yield* refuse("combo is longer than the notes hit");
    return song;
  });

  const complete = Effect.fn("Songs.complete")(function* (
    playerId: number,
    playId: number,
    result: PlayResult,
    cards: ReadonlyArray<UsedCard>,
  ) {
    const time = yield* KoreanTime.now;
    const now = DateTime.toDateUtc(time);
    const [play] = yield* db
      .update(plays)
      .set({ completedAt: now, ...result })
      .where(and(eq(plays.id, playId), eq(plays.playerId, playerId), isNull(plays.completedAt)))
      .returning()
      .pipe(Effect.orDie);
    if (play === undefined) return yield* refuse("unknown or already finished play");
    const song = yield* validate(play, result, now);
    const { difficulty } = play;
    const stars = starsFor(song, result);
    if (play.isRehearsal) return { play, stars, rhythmPoints: 0 };

    yield* db
      .insert(songStars)
      .values({ playerId, songCode: play.songCode, difficulty, stars, isAllPerfect: isAllPerfect(result), updatedAt: now })
      .onConflictDoUpdate({
        target: [songStars.playerId, songStars.songCode, songStars.difficulty],
        set: {
          stars: sql`greatest(${songStars.stars}, excluded.stars)`,
          isAllPerfect: sql`${songStars.isAllPerfect} or excluded.is_all_perfect`,
          updatedAt: now,
        },
      })
      .pipe(Effect.orDie);
    const record = { score: result.score, difficulty, stars, cards, updatedAt: now };
    yield* db
      .insert(monthlyScores)
      .values({ playerId, songCode: play.songCode, month: KoreanTime.month(time), ...record })
      .onConflictDoUpdate({
        target: [monthlyScores.playerId, monthlyScores.songCode, monthlyScores.month],
        set: record,
        setWhere: sql`${monthlyScores.score} < excluded.score`,
      })
      .pipe(Effect.orDie);

    const rhythmPoints = rhythmPointsFor(difficulty, result);
    yield* wallet.grant(playerId, "rhythm_point", rhythmPoints, `song:${play.id}`);
    return { play, stars, rhythmPoints };
  });

  return { start, complete };
});

export class Songs extends Context.Service<Songs, Effect.Success<typeof make>>()("@sslo/server/songs/Songs") {
  static readonly layer = Layer.effect(Songs, make);
}
