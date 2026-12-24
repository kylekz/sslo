import { Database } from "@sslo/database/Database";
import { missionProgress } from "@sslo/database/schema";
import { and, eq, inArray } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog, type Mission } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { prizeByItem } from "../economy/originalPrizes.ts";
import { Rewards } from "../economy/Rewards.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";

/** Something a player did that a mission may count. */
export type Deed =
  | { readonly kind: "song_cleared"; readonly songCode: number; readonly groupCode: number }
  | { readonly kind: "cards_upgraded"; readonly count: number }
  | { readonly kind: "cards_bought"; readonly count: number };

type Progress = typeof missionProgress.$inferSelect;

const MissionCode = {
  SongOfGroup: 1,
  SongOfTheDay: 2,
  DailyUpgrades: 3,
  DailyPurchases: 4,
  AllDaily: 5,
  WeeklySongs: 11,
  WeeklyUpgrades: 12,
  WeeklyPurchases: 13,
  DailySets: 14,
  AllWeekly: 15,
} as const;

/** Watching an ad, which the patched game cannot do. The client only shows the missions it receives. */
const AD_MISSIONS: ReadonlySet<number> = new Set([0, 10]);

const DAILY = 0;

const Status = { InProgress: 0, Complete: 1, Claimed: 2 } as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { missions: all } = yield* Catalog;
  const live = yield* LiveContent;
  const missions = new Map([...all].filter(([code]) => !AD_MISSIONS.has(code)));
  const rewards = yield* Rewards;

  // Looked up while starting, so a reward we do not know stops the server instead of a player's claim
  const prizes = new Map(
    Array.from(missions.values(), (mission) => [
      mission.code,
      prizeByItem(mission.item, mission.rewardQuantity),
    ]),
  );

  /**
   * The group and song of today, the same for everyone. Steps without a common factor go through all of them. Songs that
   * come out during the day wait until tomorrow, because the choice depends on how many there are.
   */
  const picks = Effect.gen(function* () {
    const now = yield* KoreanTime.now;
    const songs = Array.from((yield* live.songsAt(KoreanTime.missionDayStart(now))).values())
      .filter(({ isHidden }) => !isHidden)
      .sort((a, b) => a.code - b.code);
    const groups = [...new Set(songs.map((song) => song.groupData))].sort((a, b) => a - b);
    const index = Date.parse(KoreanTime.missionDay(now)) / MS_PER_DAY;
    const song = songs[(index * 37) % songs.length];
    return {
      group: groups[(index * 5) % groups.length],
      song: song?.code,
    };
  });
  type Picks = Effect.Success<typeof picks>;

  const periods = Effect.map(KoreanTime.now, (now) => ({
    day: KoreanTime.missionDay(now),
    week: KoreanTime.week(now),
  }));

  const periodOf = (mission: Mission, now: { readonly day: string; readonly week: string }) =>
    mission.type === DAILY ? now.day : now.week;

  /**
   * The player's current missions. A new day or week starts them again the first time they are needed. Inserting only
   * what is missing matters, because every attempt uses up an ID and the client only has room for 32 bits.
   */
  const current = Effect.fn("Missions.current")(function* (playerId: number) {
    const now = yield* periods;
    const find = db
      .select()
      .from(missionProgress)
      .where(
        and(
          eq(missionProgress.playerId, playerId),
          inArray(missionProgress.period, [now.day, now.week]),
        ),
      );
    const found = yield* find;
    const known = new Set(found.map((row) => `${row.period}:${row.missionCode}`));
    const createdAt = DateTime.toDateUtc(yield* DateTime.now);
    const missing = Array.from(missions.values(), (mission) => ({
      playerId,
      missionCode: mission.code,
      period: periodOf(mission, now),
      createdAt,
    })).filter((row) => !known.has(`${row.period}:${row.missionCode}`));
    if (missing.length > 0) yield* db.insert(missionProgress).values(missing).onConflictDoNothing();
    const rows = missing.length > 0 ? yield* find : found;
    return rows.flatMap((row) => {
      const mission = missions.get(row.missionCode);
      // On Mondays the day and the week share a date
      return mission !== undefined && row.period === periodOf(mission, now)
        ? [{ row, mission }]
        : [];
    });
  }, Effect.orDie);

  const view = (
    { row, mission }: { readonly row: Progress; readonly mission: Mission },
    { group, song }: Picks,
  ) => {
    const isComplete = row.progress >= mission.value;
    return {
      code: mission.code,
      category: mission.type,
      status:
        row.claimedAt !== null ? Status.Claimed : isComplete ? Status.Complete : Status.InProgress,
      progress: row.progress,
      progressId: row.id,
      createdAt: row.createdAt.getTime(),
      /** Fills in the names of the group and the song in the mission's text. */
      conditionScript:
        mission.code === MissionCode.SongOfGroup
          ? { group }
          : mission.code === MissionCode.SongOfTheDay
            ? { music: song }
            : null,
    };
  };

  /** How far one deed moves a mission. */
  const steps = (code: number, today: Picks, deed: Deed): number => {
    switch (code) {
      case MissionCode.SongOfGroup:
        return deed.kind === "song_cleared" && deed.groupCode === today.group ? 1 : 0;
      case MissionCode.SongOfTheDay:
        return deed.kind === "song_cleared" && deed.songCode === today.song ? 1 : 0;
      case MissionCode.WeeklySongs:
        return deed.kind === "song_cleared" ? 1 : 0;
      case MissionCode.DailyUpgrades:
      case MissionCode.WeeklyUpgrades:
        return deed.kind === "cards_upgraded" ? deed.count : 0;
      case MissionCode.DailyPurchases:
      case MissionCode.WeeklyPurchases:
        return deed.kind === "cards_bought" ? deed.count : 0;
      default:
        return 0;
    }
  };

  /** Counts a deed and tells the client, which never works out progress by itself. */
  const record = Effect.fn("Missions.record")(function* (playerId: number, deed: Deed) {
    const all = yield* current(playerId);
    const today = yield* picks;
    const progress = new Map(all.map(({ row }) => [row.missionCode, row.progress]));
    const isDone = (mission: Mission) => (progress.get(mission.code) ?? 0) >= mission.value;
    const set = (mission: Mission, value: number) =>
      progress.set(mission.code, Math.min(value, mission.value));

    for (const { row, mission } of all)
      set(mission, row.progress + steps(mission.code, today, deed));

    const wasDailyDone = all.some(
      ({ row, mission }) => mission.code === MissionCode.AllDaily && row.progress >= mission.value,
    );
    const countDone = (type: number, except: number) =>
      all.filter(
        ({ mission }) => mission.type === type && mission.code !== except && isDone(mission),
      ).length;
    const find = (code: number) => all.find(({ mission }) => mission.code === code);

    const daily = find(MissionCode.AllDaily);
    if (daily !== undefined) set(daily.mission, countDone(DAILY, MissionCode.AllDaily));
    const sets = find(MissionCode.DailySets);
    if (sets !== undefined && daily !== undefined && isDone(daily.mission) && !wasDailyDone)
      set(sets.mission, sets.row.progress + 1);
    const weekly = find(MissionCode.AllWeekly);
    if (weekly !== undefined)
      set(weekly.mission, countDone(weekly.mission.type, MissionCode.AllWeekly));

    const changed = all.flatMap(({ row, mission }) => {
      const value = progress.get(row.missionCode) ?? row.progress;
      return value === row.progress ? [] : [{ row: { ...row, progress: value }, mission }];
    });
    yield* Effect.forEach(changed, ({ row }) =>
      db
        .update(missionProgress)
        .set({ progress: row.progress })
        .where(eq(missionProgress.id, row.id))
        .pipe(Effect.orDie),
    );
    if (changed.length > 0)
      yield* push("updateMissionProgress", ...changed.map((row) => view(row, today)));
  });

  const list = Effect.fn("Missions.list")(function* (playerId: number) {
    const today = yield* picks;
    return (yield* current(playerId)).map((row) => view(row, today));
  });

  const claim = Effect.fn("Missions.claim")(function* (player: Player, progressId: number) {
    const found = (yield* current(player.id)).find(({ row }) => row.id === progressId);
    const prize = found && prizes.get(found.mission.code);
    const today = yield* picks;
    if (
      found === undefined ||
      prize === undefined ||
      view(found, today).status !== Status.Complete
    ) {
      return yield* new GameError({
        code: GameCode.MissionUnavailable,
        reason: `mission ${progressId} cannot be claimed`,
      });
    }
    const claimedAt = DateTime.toDateUtc(yield* DateTime.now);
    yield* db
      .update(missionProgress)
      .set({ claimedAt })
      .where(eq(missionProgress.id, progressId))
      .pipe(Effect.orDie);
    yield* push(
      "updateMissionProgress",
      view({ ...found, row: { ...found.row, claimedAt } }, today),
    );
    return yield* rewards.give(player, "missionReward", [prize], `mission:${progressId}`);
  });

  return { list, record, claim };
});

export class Missions extends Context.Service<Missions, Effect.Success<typeof make>>()(
  "@sslo/server/missions/Missions",
) {
  static readonly layer = Layer.effect(Missions, make);
}
