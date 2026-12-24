import { Database } from "@sslo/database/Database";
import { cards, leagueGroups, leagueMembers, players, plays } from "@sslo/database/schema";
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, max, sql } from "drizzle-orm";
import { Cache, Context, DateTime, Effect, Exit, Layer } from "effect";
import { leaderView } from "../cards/Cards.ts";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { prizeByItem } from "../economy/originalPrizes.ts";
import { Rewards } from "../economy/Rewards.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { type Player, Players } from "../players/Players.ts";

/** The client draws exactly this many places and fills the empty ones with its own made-up players. */
const GROUP_SIZE = 20;

/** A league score adds up the best songs of this many different groups. */
const COUNTED_SONGS = 5;

/** The league screen looks up every other number, and does not open if one is not a song. */
const NO_SONG = -1;

/** Any number works, as long as nothing else in the database locks on it. */
const GROUPING_LOCK = 7_340_001;

type Membership = { readonly week: string; readonly groupId: number; readonly leagueClass: number };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { leagueClasses, leagueRewards } = yield* Catalog;
  const live = yield* LiveContent;
  const accounts = yield* Players;
  const rewards = yield* Rewards;

  /** The client shows the first row for a class and place, whatever its dates say. */
  const prizes = Map.groupBy(leagueRewards.values(), (row) => `${row.leagueClass}:${row.grade}`);

  const counts = (week: string) => {
    const { start, end } = KoreanTime.weekBounds(week);
    return and(
      eq(plays.isRehearsal, false),
      isNull(plays.rejection),
      gte(plays.completedAt, start),
      lt(plays.completedAt, end),
    );
  };

  /** Puts the player into the fullest group of their class, which keeps the few players there are together. */
  const join = Effect.fnUntraced(function* (player: Player, week: string) {
    yield* db.execute(sql`select pg_advisory_xact_lock(${GROUPING_LOCK})`);
    const size = count(leagueMembers.playerId);
    const [open] = yield* db
      .select({ id: leagueGroups.id })
      .from(leagueGroups)
      .leftJoin(leagueMembers, eq(leagueMembers.groupId, leagueGroups.id))
      .where(and(eq(leagueGroups.week, week), eq(leagueGroups.leagueClass, player.leagueClass)))
      .groupBy(leagueGroups.id)
      .having(lt(size, GROUP_SIZE))
      .orderBy(desc(size))
      .limit(1);
    const [group = open] = open
      ? []
      : yield* db
          .insert(leagueGroups)
          .values({ week, leagueClass: player.leagueClass })
          .returning({ id: leagueGroups.id });
    if (group === undefined) return yield* Effect.die("insert returned nothing");
    yield* db.insert(leagueMembers).values({ playerId: player.id, week, groupId: group.id });
    return { week, groupId: group.id, leagueClass: player.leagueClass } satisfies Membership;
  }, Effect.orDie);

  /** The league that has not paid its reward yet. It can be from an earlier week if the player was away. */
  const findOpen = Effect.fnUntraced(function* (playerId: number) {
    const [membership] = yield* db
      .select({
        week: leagueMembers.week,
        groupId: leagueMembers.groupId,
        leagueClass: leagueGroups.leagueClass,
      })
      .from(leagueMembers)
      .innerJoin(leagueGroups, eq(leagueGroups.id, leagueMembers.groupId))
      .where(and(eq(leagueMembers.playerId, playerId), isNull(leagueMembers.rewardedAt)));
    return membership;
  }, Effect.orDie);

  /**
   * A whole group, or only one of its players. Scores come from the stored songs every time, so nothing can go out of
   * step with them.
   */
  const standings = Effect.fn("League.standings")(function* (
    { groupId, week }: Membership,
    onlyPlayer?: number,
  ) {
    const members = yield* db
      .select({ player: players, leader: cards })
      .from(leagueMembers)
      .innerJoin(players, eq(players.id, leagueMembers.playerId))
      .leftJoin(cards, eq(cards.id, players.leaderCardId))
      .where(
        and(
          eq(leagueMembers.groupId, groupId),
          onlyPlayer === undefined ? undefined : eq(leagueMembers.playerId, onlyPlayer),
        ),
      );
    const best = yield* db
      .selectDistinctOn([plays.playerId, plays.groupCode], {
        playerId: plays.playerId,
        songCode: plays.songCode,
        score: plays.score,
        completedAt: plays.completedAt,
      })
      .from(plays)
      .where(
        and(
          inArray(
            plays.playerId,
            members.map(({ player }) => player.id),
          ),
          counts(week),
        ),
      )
      .orderBy(plays.playerId, plays.groupCode, desc(plays.score), asc(plays.completedAt));
    const byPlayer = Map.groupBy(best, (row) => row.playerId);
    const startedAt = KoreanTime.weekBounds(week).start.getTime();

    return (
      members
        .map(({ player, leader }) => {
          const songs = (byPlayer.get(player.id) ?? [])
            .map(({ songCode, score, completedAt }) => ({
              songCode,
              score: score ?? 0,
              at: completedAt?.getTime() ?? 0,
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, COUNTED_SONGS);
          const total = songs.reduce((sum, { score }) => sum + score, 0);
          const updatedAt = Math.max(startedAt, ...songs.map(({ at }) => at));
          return { player, leaderCard: leaderView(leader), songs, total, updatedAt };
        })
        // The client sorts again by the same rules
        .sort((a, b) => b.total - a.total || a.updatedAt - b.updatedAt || b.player.id - a.player.id)
    );
  }, Effect.orDie);

  type Standing = Effect.Success<ReturnType<typeof standings>>[number];

  /** `known` are the songs in the game of the player who gets to see the row. */
  const rowView = (
    { player, leaderCard, songs, updatedAt }: Standing,
    known: ReadonlyMap<number, unknown>,
  ) => ({
    objectID: player.id,
    specialUserCode: 0,
    nickname: player.nickname,
    profileImage: player.profilePicture,
    level: 0,
    leaderCard,
    updatedAt,
    ...Object.fromEntries(
      Array.from({ length: COUNTED_SONGS }, (_, index) => [
        [
          `music${index + 1}ID`,
          known.has(songs[index]?.songCode ?? 0) ? songs[index]?.songCode : NO_SONG,
        ],
        [`score${index + 1}`, songs[index]?.score ?? 0],
      ]).flat(),
    ),
    isArenaMember: false,
  });

  /** The average total of each class, which the client shows as a guide. Finished weeks never change. */
  const averages = yield* Cache.makeWith(
    Effect.fnUntraced(function* (week: string) {
      const best = db.$with("best").as(
        db
          .select({
            playerId: plays.playerId,
            leagueClass: leagueGroups.leagueClass,
            score: max(plays.score).as("score"),
            place:
              sql<number>`row_number() over (partition by ${plays.playerId} order by max(${plays.score}) desc)`.as(
                "place",
              ),
          })
          .from(leagueMembers)
          .innerJoin(leagueGroups, eq(leagueGroups.id, leagueMembers.groupId))
          .innerJoin(plays, and(eq(plays.playerId, leagueMembers.playerId), counts(week)))
          .where(eq(leagueMembers.week, week))
          .groupBy(plays.playerId, leagueGroups.leagueClass, plays.groupCode),
      );
      const totals = db.$with("totals").as(
        db
          .select({
            leagueClass: best.leagueClass,
            total: sql<number>`sum(${best.score})`.as("total"),
          })
          .from(best)
          .where(sql`${best.place} <= ${COUNTED_SONGS}`)
          .groupBy(best.playerId, best.leagueClass),
      );
      const rows = yield* db
        .with(best, totals)
        .select({
          leagueClass: totals.leagueClass,
          average: sql<number>`round(avg(${totals.total}))::int`,
        })
        .from(totals)
        .groupBy(totals.leagueClass);
      const byClass = new Map(rows.map((row) => [row.leagueClass, row.average]));
      return Array.from(leagueClasses.keys(), (code) => byClass.get(code) ?? 0);
    }),
    // A failure must not be remembered, or one bad moment would last for an hour
    { capacity: 4, timeToLive: (exit) => (Exit.isSuccess(exit) ? "1 hour" : 0) },
  );

  /** Login needs a league but not its averages, so zeros are better than an error. */
  const averagesOf = (week: string) =>
    Cache.get(averages, week).pipe(
      Effect.catchCause((cause) =>
        Effect.as(
          Effect.logError("Could not read the league averages", cause),
          Array.from(leagueClasses.keys(), () => 0),
        ),
      ),
    );

  /** An ended league keeps coming back until its reward is claimed, because the client only then asks for it. */
  const current = Effect.fn("League.current")(function* (player: Player) {
    const now = yield* KoreanTime.now;
    const membership = (yield* findOpen(player.id)) ?? (yield* join(player, KoreanTime.week(now)));
    const known = yield* live.knownSongs;
    return {
      leagueClass: membership.leagueClass,
      lastWeekAverage: yield* averagesOf(KoreanTime.week(DateTime.subtract(now, { days: 7 }))),
      endAt: KoreanTime.weekBounds(membership.week).end.getTime(),
      ranking: (yield* standings(membership)).map((row) => rowView(row, known)),
    };
  });

  /** Pays for the place in an ended league and moves the player up or down. */
  const claim = Effect.fn("League.claim")(function* (player: Player) {
    const membership = yield* findOpen(player.id);
    const now = yield* KoreanTime.now;
    if (membership === undefined || membership.week === KoreanTime.week(now)) {
      return yield* new GameError({ code: GameCode.LeagueNotOver, reason: "no league has ended" });
    }
    const ranking = yield* standings(membership);
    const place = ranking.findIndex((row) => row.player.id === player.id);
    const { leagueClass } = membership;
    const rules = leagueClasses.get(leagueClass);
    const own = ranking[place];
    if (rules === undefined || own === undefined)
      return yield* Effect.die(`class ${leagueClass} has no place for player ${player.id}`);

    const isUp = place < rules.promote && own.total > 0;
    // The last places are counted from a full group, as on the client, and everyone without a score moves down
    const isDown = rules.degrade > 0 && (own.total === 0 || place >= GROUP_SIZE - rules.degrade);
    const updateClass = leagueClass + (isUp ? 1 : isDown ? -1 : 0);
    yield* accounts.update(player.id, { leagueClass: updateClass });
    yield* db
      .update(leagueMembers)
      .set({ rewardedAt: DateTime.toDateUtc(now) })
      .where(and(eq(leagueMembers.playerId, player.id), eq(leagueMembers.week, membership.week)))
      .pipe(Effect.orDie);

    const [prize] = own.total === 0 ? [] : (prizes.get(`${leagueClass}:${place}`) ?? []);
    const reason = `league:${membership.week}`;
    const reward = prize
      ? yield* rewards.give(
          player,
          "leagueReward",
          [prizeByItem(prize.itemType, prize.quantity)],
          reason,
        )
      : [];
    const rankInfo = ranking.map((row) => ({
      objectID: row.player.id,
      nickname: row.player.nickname,
      specialUserCode: 0,
      userType: 0,
      profileImage: row.player.profilePicture,
      leaderCard: row.leaderCard,
      updateAt: row.updatedAt,
      totalScore: row.total,
    }));
    return { leagueClass, updateClass, reward, rankInfo };
  });

  /** Another player's own row, for their profile. */
  const find = Effect.fn("League.find")(function* (player: Player) {
    const known = yield* live.knownSongs;
    const membership = yield* findOpen(player.id);
    const [own] = membership === undefined ? [] : yield* standings(membership, player.id);
    // The profile does not open without a row, but someone who has never seen the lobby is in no league yet
    const nothing = { player, leaderCard: null, songs: [], total: 0, updatedAt: 0 };
    return {
      leagueClass: membership?.leagueClass ?? player.leagueClass,
      ...rowView(own ?? nothing, known),
    };
  });

  return { current, claim, find };
});

export class League extends Context.Service<League, Effect.Success<typeof make>>()(
  "@sslo/server/league/League",
) {
  static readonly layer = Layer.effect(League, make);
}
