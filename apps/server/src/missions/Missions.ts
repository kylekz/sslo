import { type EventRun, gameCodeOf, isRunning, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import {
  countedMissions,
  type EventMission,
  type MissionEvent,
  type MissionPeriod,
  missionsIn,
  type RegularMission,
} from "@sslo/content/missions";
import { Database } from "@sslo/database/Database";
import { missionProgress } from "@sslo/database/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import { Context, DateTime, Effect, Equal, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { numberedRuns } from "../content/missionNumbers.ts";
import { Rewards } from "../economy/Rewards.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";
import type { Deed } from "./deeds.ts";
import { advance, type Facts, isAboutDeeds, type Tally } from "./progress.ts";

type Row = typeof missionProgress.$inferSelect;

/** A daily or weekly mission of today or this week. */
type OfPeriod = {
  readonly kind: "period";
  readonly mission: RegularMission;
  /** The Korean date its day or week started on. */
  readonly period: string;
  readonly needed: number;
};

type OfEvent = {
  readonly kind: "event";
  readonly mission: EventMission;
  readonly run: EventRun;
  /** The event as the player's game shows it, without missions that are gone since. */
  readonly event: MissionEvent;
  readonly tab: number;
  /** What the player's game calls it. */
  readonly number: number;
  readonly needed: number;
};

type Tracked<Mission extends OfPeriod | OfEvent = OfPeriod | OfEvent> = Mission & {
  readonly row: Row;
};

const CATEGORY = { daily: 0, weekly: 1, event: 2 } as const;

const Status = { InProgress: 0, Complete: 1, Claimed: 2 } as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The clock of the game can be ahead of ours. It opens an event by itself, and needs its missions then. */
const TOLERANCE = 5_000;

const isDone = ({ row, needed }: Tracked): boolean => row.progress >= needed;

const withTally = <Mission extends Tracked>(
  mission: Mission,
  { progress, counted }: Tally,
): Mission => ({
  ...mission,
  row: { ...mission.row, progress: Math.min(progress, mission.needed), counted: [...counted] },
});

const countDone = (missions: ReadonlyArray<Tracked>): Tally => ({
  progress: missions.filter(isDone).length,
  counted: [],
});

/** Counts deeds for an event, then for the missions that count others: first those of a tab, then of the event. */
const settleEvent = (
  missions: ReadonlyArray<Tracked<OfEvent>>,
  deeds: ReadonlyArray<Deed>,
  facts: Facts,
): ReadonlyArray<Tracked<OfEvent>> => {
  const countOthers =
    (of: "tab" | "event") =>
    (tracked: Tracked<OfEvent>, _: number, all: ReadonlyArray<Tracked<OfEvent>>) => {
      const { event, tab, mission } = tracked;
      const page = event.tabs[tab - 1];
      if (mission.goal.kind !== "missions" || mission.goal.of !== of || page === undefined)
        return tracked;
      const others = new Set(countedMissions(mission.goal, page, event).map(({ code }) => code));
      return withTally(tracked, countDone(all.filter((other) => others.has(other.mission.code))));
    };
  return missions
    .map((tracked) =>
      isAboutDeeds(tracked.mission.goal)
        ? withTally(tracked, advance(tracked.mission.goal, tracked.row, deeds, facts))
        : tracked,
    )
    .map(countOthers("tab"))
    .map(countOthers("event"));
};

/** The same for daily missions, then for the weekly one about them, and then for the other weekly ones. */
const settlePeriods = (
  missions: ReadonlyArray<Tracked<OfPeriod>>,
  deeds: ReadonlyArray<Deed>,
  facts: Facts,
): ReadonlyArray<Tracked<OfPeriod>> => {
  const countOthers =
    (period: MissionPeriod) =>
    (tracked: Tracked<OfPeriod>, _: number, all: ReadonlyArray<Tracked<OfPeriod>>) =>
      tracked.mission.period === period && tracked.mission.goal.kind === "missions"
        ? withTally(
            tracked,
            countDone(
              all.filter(
                ({ mission }) => mission.period === period && mission.goal.kind !== "missions",
              ),
            ),
          )
        : tracked;
  const isSetDone = (all: ReadonlyArray<Tracked<OfPeriod>>): boolean => {
    const sets = all.filter(
      ({ mission }) => mission.period === "daily" && mission.goal.kind === "missions",
    );
    return sets.length > 0 && sets.every(isDone);
  };
  const daily = missions
    .map((tracked) =>
      isAboutDeeds(tracked.mission.goal)
        ? withTally(tracked, advance(tracked.mission.goal, tracked.row, deeds, facts))
        : tracked,
    )
    .map(countOthers("daily"));
  const isNewSet = isSetDone(daily) && !isSetDone(missions);
  return daily
    .map((tracked) =>
      isNewSet && tracked.mission.goal.kind === "daily_sets"
        ? withTally(tracked, { progress: tracked.row.progress + 1, counted: [] })
        : tracked,
    )
    .map(countOthers("weekly"));
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { cards } = yield* Catalog;
  const live = yield* LiveContent;
  const rewards = yield* Rewards;

  /**
   * The group and song of today, the same for everyone. Steps without a common factor go through all of them. Songs that
   * come out during the day wait until tomorrow, because the choice depends on how many there are.
   */
  const today = Effect.gen(function* () {
    const now = yield* KoreanTime.now;
    const { songs: all } = yield* live.knownAt(KoreanTime.missionDayStart(now));
    const songs = Array.from(all.values())
      .filter(({ isHidden }) => !isHidden)
      .sort((a, b) => a.code - b.code);
    const groups = [...new Set(songs.map((song) => song.groupData))].sort((a, b) => a - b);
    const index = Date.parse(KoreanTime.missionDay(now)) / MS_PER_DAY;
    return {
      group: groups[(index * 5) % groups.length],
      song: songs[(index * 37) % songs.length]?.code,
    };
  });

  /**
   * The missions of the pool that are on today or this week, the same for everyone. They take turns, so that all come
   * up equally often. Changes of the pool wait for the next day or week.
   */
  const pickFromPool = Effect.fnUntraced(function* (
    period: MissionPeriod,
    start: Date,
    index: number,
  ) {
    const { content, catalog } = yield* live.knownAt(start);
    const pool = catalog.missions
      .filter((mission) => mission.period === period && mission.use === "pool")
      .map(({ code }) => code)
      .sort((a, b) => a - b);
    const size = Math.min(content.missionPool[period], pool.length);
    return Array.from({ length: size }, (_, place) => pool[(index * size + place) % pool.length]);
  });

  const missionsOfPeriods = Effect.fnUntraced(function* (shown: Revision, newest: Revision) {
    const now = yield* KoreanTime.now;
    const dates = { daily: KoreanTime.missionDay(now), weekly: KoreanTime.week(now) };
    const picked = new Set([
      ...(yield* pickFromPool(
        "daily",
        KoreanTime.missionDayStart(now),
        Date.parse(dates.daily) / MS_PER_DAY,
      )),
      ...(yield* pickFromPool(
        "weekly",
        KoreanTime.weekBounds(dates.weekly).start,
        Math.floor(Date.parse(dates.weekly) / MS_PER_DAY / 7),
      )),
    ]);
    const kept = new Set(newest.catalog.missions.map(({ code }) => code));
    return shown.catalog.missions
      .filter(({ code, use }) => kept.has(code) && (use === "always" || picked.has(code)))
      .map((mission): OfPeriod => ({
        kind: "period",
        mission,
        period: dates[mission.period],
        needed: mission.goal.count,
      }));
  });

  const missionsOfEvents = Effect.fnUntraced(function* (shown: Revision, newest: Revision) {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const isOn = (run: EventRun) => isRunning(run, time) || isRunning(run, time + TOLERANCE);
    return numberedRuns(shown).flatMap(({ run, event, first }): ReadonlyArray<OfEvent> => {
      const isKept = newest.content.events.some((other) => other.id === run.id && isOn(other));
      if (!isOn(run) || !isKept) return [];
      const kept = new Set(
        newest.catalog.events.flatMap((other) =>
          other.kind === "missions" && isRunOf(run, other)
            ? missionsIn(other).map(({ mission }) => mission.code)
            : [],
        ),
      );
      const numbers = new Map(
        missionsIn(event).map(({ mission }, index) => [mission.code, first + index]),
      );
      const left = {
        ...event,
        tabs: event.tabs.map((tab) => ({
          ...tab,
          missions: tab.missions.filter(({ code }) => kept.has(code)),
        })),
      };
      return missionsIn(left).map(({ mission, tab, count }) => ({
        kind: "event",
        mission,
        run,
        event: left,
        tab,
        number: numbers.get(mission.code) ?? first,
        needed: count,
      }));
    });
  });

  /**
   * The missions that are on for the player, and how far they are. Their game only knows what was published when it
   * started, and what is gone since does not count any more.
   *
   * Rows for a new day, week or event are added the first time they are needed. Inserting only what is missing matters,
   * because every attempt uses up an ID and the client only has room for 32 bits.
   */
  const current = Effect.fn("Missions.current")(function* (playerId: number) {
    const shown = yield* live.atLogin;
    const newest = yield* live.current;
    const periods = yield* missionsOfPeriods(shown, newest);
    const events = yield* missionsOfEvents(shown, newest);

    const find = db
      .select()
      .from(missionProgress)
      .where(
        and(
          eq(missionProgress.playerId, playerId),
          or(
            inArray(missionProgress.period, [...new Set(periods.map(({ period }) => period))]),
            inArray(missionProgress.runId, [...new Set(events.map(({ run }) => run.id))]),
          ),
        ),
      );
    const keyOf = ({ period, runId, missionCode }: Pick<Row, "period" | "runId" | "missionCode">) =>
      `${period}:${runId}:${missionCode}`;
    const byKey = (rows: ReadonlyArray<Row>) => new Map(rows.map((row) => [keyOf(row), row]));
    const found = byKey(yield* find);
    const createdAt = DateTime.toDateUtc(yield* DateTime.now);
    const missing = [
      ...periods.map(({ mission, period }) => ({ missionCode: mission.code, period, runId: null })),
      ...events.map(({ mission, run }) => ({
        missionCode: mission.code,
        period: null,
        runId: run.id,
      })),
    ].filter((key) => !found.has(keyOf(key)));
    if (missing.length > 0)
      yield* db
        .insert(missionProgress)
        .values(missing.map((key) => ({ playerId, ...key, createdAt })))
        .onConflictDoNothing();
    const rows = missing.length > 0 ? byKey(yield* find) : found;

    const track = <Mission extends OfPeriod | OfEvent>(
      mission: Mission,
      period: string | null,
      runId: number | null,
    ): ReadonlyArray<Tracked<Mission>> => {
      const row = rows.get(keyOf({ missionCode: mission.mission.code, period, runId }));
      return row === undefined ? [] : [{ ...mission, row }];
    };
    return {
      periods: periods.flatMap((mission) => track(mission, mission.period, null)),
      events: events.flatMap((mission) => track(mission, null, mission.run.id)),
      newest,
    };
  }, Effect.orDie);

  const view = (tracked: Tracked, { group, song }: Facts["today"]) => {
    const { row, needed } = tracked;
    const progress = {
      status:
        row.claimedAt !== null
          ? Status.Claimed
          : isDone(tracked)
            ? Status.Complete
            : Status.InProgress,
      progress: Math.min(row.progress, needed),
      progressId: row.id,
      createdAt: row.createdAt.getTime(),
    };
    if (tracked.kind === "event") {
      const { run, tab, number } = tracked;
      return {
        code: number,
        category: CATEGORY.event,
        ...progress,
        conditionScript: null,
        eventCode: gameCodeOf(run),
        groupCode: tab,
        startedAt: momentOf(run.startsAt),
        endedAt: momentOf(run.endsAt),
      };
    }
    const { code, period, goal } = tracked.mission;
    const scope = goal.kind === "songs" ? goal.songs.kind : undefined;
    return {
      code,
      category: CATEGORY[period],
      ...progress,
      /** Fills in the names of the group and the song in the mission's text. */
      conditionScript:
        scope === "group_of_the_day"
          ? { group }
          : scope === "song_of_the_day"
            ? { music: song }
            : null,
    };
  };

  /** Counts what a player did, and tells the client, which never works out progress by itself. */
  const record = Effect.fn("Missions.record")(function* (
    playerId: number,
    deeds: ReadonlyArray<Deed>,
  ) {
    if (deeds.length === 0) return;
    const { periods, events, newest } = yield* current(playerId);
    const members = newest.catalog.groups.flatMap((group) => group.members);
    const facts: Facts = {
      card: (code) => cards.get(code),
      artistOf: (member) => members.find(({ code }) => code === member)?.artist,
      today: yield* today,
    };
    const before = new Map([...periods, ...events].map(({ row }) => [row.id, row]));
    const byRun = Map.groupBy(events, ({ run }) => run.id);
    const changed = [
      ...settlePeriods(periods, deeds, facts),
      ...[...byRun.values()].flatMap((missions) => settleEvent(missions, deeds, facts)),
    ].filter(({ row }) => {
      const old = before.get(row.id);
      return old?.progress !== row.progress || old.counted.length !== row.counted.length;
    });
    yield* Effect.forEach(changed, ({ row: { id, progress, counted } }) =>
      db
        .update(missionProgress)
        .set({ progress, counted })
        .where(eq(missionProgress.id, id))
        .pipe(Effect.orDie),
    );
    if (changed.length > 0)
      yield* push("updateMissionProgress", ...changed.map((tracked) => view(tracked, facts.today)));
  });

  /** The daily and weekly missions. */
  const list = Effect.fn("Missions.list")(function* (playerId: number) {
    const picked = yield* today;
    return (yield* current(playerId)).periods.map((tracked) => view(tracked, picked));
  });

  /** The missions of all events that are on. */
  const listEvents = Effect.fn("Missions.listEvents")(function* (playerId: number) {
    const picked = yield* today;
    return (yield* current(playerId)).events.map((tracked) => view(tracked, picked));
  });

  /** The mission as it is published now. */
  const newestOf = ({ content: _, catalog }: Revision, tracked: Tracked) =>
    tracked.kind === "period"
      ? catalog.missions.find(({ code }) => code === tracked.mission.code)
      : catalog.events
          .flatMap((event) =>
            event.kind === "missions" && isRunOf(tracked.run, event) ? missionsIn(event) : [],
          )
          .find(({ mission }) => mission.code === tracked.mission.code)?.mission;

  const claim = Effect.fn("Missions.claim")(function* (player: Player, progressId: number) {
    const { periods, events, newest } = yield* current(player.id);
    const found = [...periods, ...events].find(({ row }) => row.id === progressId);
    const picked = yield* today;
    if (found === undefined || view(found, picked).status !== Status.Complete) {
      return yield* new GameError({
        code: GameCode.MissionUnavailable,
        reason: `mission ${progressId} cannot be claimed`,
      });
    }
    const { goal, reward } = found.mission;
    const published = newestOf(newest, found);
    // A restart brings the game what is asked and promised now
    if (!Equal.equals([goal, reward], [published?.goal, published?.reward]))
      return yield* refuse(`mission ${progressId} has changed`);
    const claimedAt = DateTime.toDateUtc(yield* DateTime.now);
    yield* db
      .update(missionProgress)
      .set({ claimedAt })
      .where(eq(missionProgress.id, progressId))
      .pipe(Effect.orDie);
    yield* push(
      "updateMissionProgress",
      view({ ...found, row: { ...found.row, claimedAt } }, picked),
    );
    return yield* rewards.give(player, "missionReward", [reward], `mission:${progressId}`);
  });

  return { list, listEvents, record, claim };
});

/** Daily, weekly and event missions. What they ask for is in the publications, and the rules are in progress.ts. */
export class Missions extends Context.Service<Missions, Effect.Success<typeof make>>()(
  "@sslo/server/missions/Missions",
) {
  static readonly layer = Layer.effect(Missions, make);
}
