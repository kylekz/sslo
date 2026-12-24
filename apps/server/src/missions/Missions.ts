import { type EventRun, gameCodeOf, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import {
  countedMissions,
  type EventMission,
  type MissionEvent,
  type MissionPeriod,
  missionsIn,
  type PassMission,
  type RegularMission,
} from "@sslo/content/missions";
import { passMissions, weekdayOf, weekOfPass } from "@sslo/content/passes";
import { Database } from "@sslo/database/Database";
import { missionProgress } from "@sslo/database/schema";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { Context, DateTime, Effect, Equal, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { numberedPasses, numberedRuns } from "../content/missionNumbers.ts";
import { Rewards } from "../economy/Rewards.ts";
import { CLOCK_TOLERANCE, isOn, isStillOn } from "../events/runs.ts";
import { GameCode, GameError } from "../game/GameError.ts";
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
  /** Whether staff took it out of the event since the login, or the event off the schedule. It does not count then. */
  readonly isGone: boolean;
};

type OfPass = {
  readonly kind: "pass";
  readonly mission: PassMission;
  readonly run: EventRun;
  /** The Korean date of a daily one. It comes back a week later. Weekly ones stay until the pass ends. */
  readonly period: string | null;
  /** What the player's game calls it. */
  readonly number: number;
  readonly needed: number;
  /** Whether staff ended the pass since the login. The game still shows it. */
  readonly isGone: boolean;
};

type AnyMission = OfPeriod | OfEvent | OfPass;
type Tracked<Mission extends AnyMission = AnyMission> = Mission & { readonly row: Row };

const CATEGORY = { daily: 0, weekly: 1, event: 2, passDaily: 3, passWeekly: 4 } as const;

const Status = { InProgress: 0, Complete: 1, Claimed: 2 } as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** One that was claimed stays done, also if it asks for more since then. */
const isDone = ({ row, needed }: Tracked): boolean =>
  row.claimedAt !== null || row.progress >= needed;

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
  const setsIn = (all: ReadonlyArray<Tracked<OfPeriod>>) =>
    all.filter(({ mission }) => mission.period === "daily" && mission.goal.kind === "missions");
  const isSetDone = (all: ReadonlyArray<Tracked<OfPeriod>>): boolean => {
    const sets = setsIn(all);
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
  // Such as 20261224. Staff can change the missions of a day after somebody has finished them, but it only counts once
  const [day] = setsIn(daily).map(({ period }) => Number(period.replaceAll("-", "")));
  return daily
    .map((tracked) =>
      isNewSet &&
      day !== undefined &&
      tracked.mission.goal.kind === "daily_sets" &&
      !tracked.row.counted.includes(day)
        ? withTally(tracked, {
            progress: tracked.row.progress + 1,
            counted: [...tracked.row.counted, day],
          })
        : tracked,
    )
    .map(countOthers("weekly"));
};

/** What a mission asks for and gives. */
const termsOf = (mission: AnyMission["mission"]) => [
  mission.goal,
  "points" in mission ? mission.points : mission.reward,
];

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
    return numberedRuns(shown).flatMap(({ run, event, first }): ReadonlyArray<OfEvent> => {
      if (!isOn(run, time)) return [];
      const published = isStillOn(run, newest, time) ? newest.catalog.events : [];
      const kept = new Set(
        published.flatMap((other) =>
          other.kind === "missions" && isRunOf(run, other)
            ? missionsIn(other).map(({ mission }) => mission.code)
            : [],
        ),
      );
      const left = {
        ...event,
        tabs: event.tabs.map((tab) => ({
          ...tab,
          missions: tab.missions.filter(({ code }) => kept.has(code)),
        })),
      };
      const counts = new Map(missionsIn(left).map(({ mission, count }) => [mission.code, count]));
      return missionsIn(event).map(({ mission, tab, count }, index) => ({
        kind: "event",
        mission,
        run,
        event: left,
        tab,
        number: first + index,
        needed: counts.get(mission.code) ?? count,
        isGone: !counts.has(mission.code),
      }));
    });
  });

  /**
   * The days and weeks of a pass begin at midnight, and not at two like those of all other missions. If staff change a
   * mission, players keep the one that their game shows until they open it again. The pass screen could only tell them
   * to restart it.
   */
  const missionsOfPasses = Effect.fnUntraced(function* (shown: Revision, newest: Revision) {
    const now = yield* KoreanTime.now;
    // The game only shows those of its own weekday. Around midnight, that can be the day before or after ours
    const days = [
      ...new Set(
        [-CLOCK_TOLERANCE, 0, CLOCK_TOLERANCE].map((milliseconds) =>
          KoreanTime.day(DateTime.add(now, { milliseconds })),
        ),
      ),
    ];
    return numberedPasses(shown).flatMap(({ run, pass, firstMission }) => {
      if (!isOn(run, now.epochMilliseconds)) return [];
      const isGone = !isStillOn(run, newest, now.epochMilliseconds);
      const week = Math.max(...days.map((day) => weekOfPass(run, day)));
      return passMissions(pass).flatMap(({ mission, time }, index): ReadonlyArray<OfPass> => {
        const periods =
          time.kind === "day"
            ? days.filter((day) => weekdayOf(day) === time.weekday)
            : time.week <= week
              ? [null]
              : [];
        return periods.map((period) => ({
          kind: "pass",
          mission,
          run,
          period,
          number: firstMission + index,
          needed: mission.goal.count,
          isGone,
        }));
      });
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
    const passes = yield* missionsOfPasses(shown, newest);

    const datesOf = (missions: ReadonlyArray<OfPeriod | OfPass>) => [
      ...new Set(missions.flatMap(({ period }) => period ?? [])),
    ];
    const runsOf = (missions: ReadonlyArray<OfEvent | OfPass>) => [
      ...new Set(missions.map(({ run }) => run.id)),
    ];
    const find = db
      .select()
      .from(missionProgress)
      .where(
        and(
          eq(missionProgress.playerId, playerId),
          or(
            and(isNull(missionProgress.runId), inArray(missionProgress.period, datesOf(periods))),
            and(
              inArray(missionProgress.runId, runsOf([...events, ...passes])),
              // Not the daily missions of all days before
              or(isNull(missionProgress.period), inArray(missionProgress.period, datesOf(passes))),
            ),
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
      ...passes.map(({ mission, period, run }) => ({
        missionCode: mission.code,
        period,
        runId: run.id,
      })),
    ].filter((key) => !found.has(keyOf(key)));
    if (missing.length > 0)
      yield* db
        .insert(missionProgress)
        .values(missing.map((key) => ({ playerId, ...key, createdAt })))
        .onConflictDoNothing();
    const rows = missing.length > 0 ? byKey(yield* find) : found;

    const track = <Mission extends AnyMission>(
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
      passes: passes.flatMap((mission) => track(mission, mission.period, mission.run.id)),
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
    if (tracked.kind === "pass") {
      const { run, number, period } = tracked;
      return {
        code: number,
        category: period === null ? CATEGORY.passWeekly : CATEGORY.passDaily,
        ...progress,
        conditionScript: null,
        starPassID: gameCodeOf(run),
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
    const { periods, events, passes, newest } = yield* current(playerId);
    const members = newest.catalog.groups.flatMap((group) => group.members);
    const facts: Facts = {
      card: (code) => cards.get(code),
      artistOf: (member) => members.find(({ code }) => code === member)?.artist,
      today: yield* today,
    };
    const before = new Map([...periods, ...events, ...passes].map(({ row }) => [row.id, row]));
    const byRun = Map.groupBy(
      events.filter(({ isGone }) => !isGone),
      ({ run }) => run.id,
    );
    const changed = [
      ...settlePeriods(periods, deeds, facts),
      ...[...byRun.values()].flatMap((missions) => settleEvent(missions, deeds, facts)),
      ...passes
        .filter(({ isGone }) => !isGone)
        .map((tracked) =>
          withTally(tracked, advance(tracked.mission.goal, tracked.row, deeds, facts)),
        ),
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

  /** The missions as they are published now, among those that a mission can be. */
  const newestLike = (
    { catalog }: Revision,
    tracked: Tracked<OfPeriod | OfEvent>,
  ): ReadonlyArray<RegularMission | EventMission> =>
    tracked.kind === "period"
      ? catalog.missions
      : catalog.events.flatMap((event) =>
          event.kind === "missions" && isRunOf(tracked.run, event)
            ? missionsIn(event).map(({ mission }) => mission)
            : [],
        );

  /** Whether a mission still asks for and promises what the player's game says. */
  const isUpToDate = (newest: Revision, tracked: Tracked): boolean => {
    if (tracked.kind !== "period" && tracked.isGone) return false;
    if (tracked.kind === "pass") return true;
    const published = newestLike(newest, tracked).find(({ code }) => code === tracked.mission.code);
    return published !== undefined && Equal.equals(termsOf(tracked.mission), termsOf(published));
  };

  /** Whether the game gets a mission. It would offer the old reward of one that changed again and again. */
  const isShown = (newest: Revision) => (tracked: Tracked) =>
    tracked.row.claimedAt !== null || isUpToDate(newest, tracked);

  /** The daily and weekly missions. */
  const list = Effect.fn("Missions.list")(function* (playerId: number) {
    const { periods, newest } = yield* current(playerId);
    const picked = yield* today;
    return periods.filter(isShown(newest)).map((tracked) => view(tracked, picked));
  });

  /**
   * The missions of all events that the player's game shows. It makes the tabs from them, and an event without any
   * never stops loading. So a tab that would be empty keeps the missions that are gone, which cannot be claimed.
   */
  const listEvents = Effect.fn("Missions.listEvents")(function* (playerId: number) {
    const { events, newest } = yield* current(playerId);
    const picked = yield* today;
    const tabOf = ({ run, tab }: OfEvent) => `${run.id}:${tab}`;
    const shown = events.filter(isShown(newest));
    const tabs = new Set(shown.map(tabOf));
    return events
      .filter((tracked) => shown.includes(tracked) || !tabs.has(tabOf(tracked)))
      .map((tracked) => view(tracked, picked));
  });

  /** Marks a mission as claimed, which has to be finished and still ask for the same as when the player logged in. */
  const take = Effect.fnUntraced(function* <Mission extends AnyMission>(
    missions: ReadonlyArray<Tracked<Mission>>,
    progressId: number,
    newest: Revision,
  ) {
    const found = missions.find(({ row }) => row.id === progressId);
    const picked = yield* today;
    if (
      found === undefined ||
      view(found, picked).status !== Status.Complete ||
      !isUpToDate(newest, found)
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
      view({ ...found, row: { ...found.row, claimedAt } }, picked),
    );
    return found;
  });

  const claim = Effect.fn("Missions.claim")(function* (player: Player, progressId: number) {
    const { periods, events, newest } = yield* current(player.id);
    const { mission } = yield* take([...periods, ...events], progressId, newest);
    return yield* rewards.give(player, "missionReward", [mission.reward], `mission:${progressId}`);
  });

  /** The missions of all star passes that the player's game shows. It builds their tabs from its own tables. */
  const listPasses = Effect.fn("Missions.listPasses")(function* (playerId: number) {
    const picked = yield* today;
    return (yield* current(playerId)).passes.map((tracked) => view(tracked, picked));
  });

  /**
   * The same as `claim` for a mission of a star pass. Returns the points that it is worth, and for which run, or nothing
   * for a pass that is over.
   */
  const claimPoints = Effect.fn("Missions.claimPoints")(function* (
    playerId: number,
    progressId: number,
  ) {
    const { passes, newest } = yield* current(playerId);
    if (passes.some(({ row, isGone }) => row.id === progressId && isGone)) return undefined;
    const { mission, run } = yield* take(passes, progressId, newest);
    return { points: mission.points, run };
  });

  return { list, listEvents, listPasses, record, claim, claimPoints };
});

/** The missions of days, weeks, events and star passes. What they ask for is in the publications, and the rules are in progress.ts. */
export class Missions extends Context.Service<Missions, Effect.Success<typeof make>>()(
  "@sslo/server/missions/Missions",
) {
  static readonly layer = Layer.effect(Missions, make);
}
