import { Schema } from "effect";
import { Prize } from "./prizes.ts";
import { EventText } from "./texts.ts";

/** Where a picture is, below the address the game downloads its files from. */
const PicturePath = Schema.String;

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const Count = between(1, 100_000);
/** The place in GRADE_LETTERS. 0 lets every card count. */
const LowestGrade = Schema.Literals([0, 1, 2, 3, 4]);

const SONG_SCOPES = [
  Schema.Struct({ kind: Schema.Literal("any") }),
  /** The songs of one album. */
  Schema.Struct({ kind: Schema.Literal("group"), group: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("song"), song: Schema.Int }),
] as const;

/** Which songs a mission is about. */
export const SongScope = Schema.Union(SONG_SCOPES);
export type SongScope = typeof SongScope.Type;

/** Daily missions can also be about what the server picks each day, the same for everyone. */
const DailySongScope = Schema.Union([
  ...SONG_SCOPES,
  Schema.Struct({ kind: Schema.Literal("group_of_the_day") }),
  Schema.Struct({ kind: Schema.Literal("song_of_the_day") }),
]);

/** Which cards a mission is about. Limited cards count like all others. */
export const CardScope = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("any") }),
  /** One person, in all albums. */
  Schema.Struct({ kind: Schema.Literal("artist"), artist: Schema.Int }),
  /** One album, and only one member's cards unless `member` is null. */
  Schema.Struct({
    kind: Schema.Literal("group"),
    group: Schema.Int,
    member: Schema.NullOr(Schema.Int),
  }),
  Schema.Struct({
    kind: Schema.Literal("theme"),
    theme: Schema.Int,
    member: Schema.NullOr(Schema.Int),
  }),
]);
export type CardScope = typeof CardScope.Type;

const songGoal = <Scope extends Schema.Top>(songs: Scope) =>
  Schema.Struct({
    kind: Schema.Literal("songs"),
    songs,
    /** The game's number for easy, normal or hard, or null for any. */
    difficulty: Schema.NullOr(Schema.Literals([0, 1, 2])),
    /** Without a limit where these are null. No miss is what the game calls 3 stars. */
    maxMisses: Schema.NullOr(between(0, 10_000)),
    maxGoods: Schema.NullOr(between(0, 10_000)),
    minSuperPerfects: Schema.NullOr(between(1, 10_000)),
    minScore: Schema.NullOr(between(1, 100_000_000)),
    isFullCombo: Schema.Boolean,
    /** Whether each song only counts once. */
    isDistinct: Schema.Boolean,
    count: Count,
  });

const CardGoal = Schema.Struct({
  kind: Schema.Literal("cards"),
  cards: CardScope,
  grade: LowestGrade,
  isPrism: Schema.Boolean,
  /** Whether a card counts that was made by merging two of a lower grade. */
  includesUpgrades: Schema.Boolean,
  /** Whether each card only counts once, however many copies the player gets. */
  isDistinct: Schema.Boolean,
  count: Count,
});

const PowerUpGoal = Schema.Struct({
  kind: Schema.Literal("power_ups"),
  /** The album of the card that gets stronger, or null for any. */
  group: Schema.NullOr(Schema.Int),
  grade: LowestGrade,
  /** Whether only the ones that work count. */
  isSuccess: Schema.Boolean,
  count: Count,
});

const COMMON_GOALS = [
  CardGoal,
  PowerUpGoal,
  /** Cards bought in the shop. A pack of 10 counts as 10. */
  Schema.Struct({ kind: Schema.Literal("purchases"), count: Count }),
  /** Days on which the player collected the attendance reward. */
  Schema.Struct({ kind: Schema.Literal("attendance"), count: Count }),
] as const;

/** What to do for a mission of an event. */
export const EventGoal = Schema.Union([
  songGoal(SongScope),
  ...COMMON_GOALS,
  /**
   * Finishing other missions: those of the same tab, or everything in the event but the missions that ask for that
   * themselves.
   */
  Schema.Struct({
    kind: Schema.Literal("missions"),
    of: Schema.Literals(["tab", "event"]),
    count: Schema.Union([Count, Schema.Literal("all")]),
  }),
]);
export type EventGoal = typeof EventGoal.Type;

/** What to do for a mission of a star pass. */
export const PassGoal = Schema.Union([songGoal(SongScope), ...COMMON_GOALS]);
export type PassGoal = typeof PassGoal.Type;

/** Finishing other missions of the same day or week. */
const PeriodGoal = Schema.Struct({ kind: Schema.Literal("missions"), count: Count });

const DailyGoal = Schema.Union([songGoal(DailySongScope), ...COMMON_GOALS, PeriodGoal]);

const WeeklyGoal = Schema.Union([
  songGoal(SongScope),
  ...COMMON_GOALS,
  PeriodGoal,
  /** Days on which the daily mission for finishing others was finished. */
  Schema.Struct({ kind: Schema.Literal("daily_sets"), count: Count }),
]);

export type RegularGoal = typeof DailyGoal.Type | typeof WeeklyGoal.Type;

/** What counts what a player does, and not other missions. */
export type DeedGoal = Exclude<EventGoal | RegularGoal, { kind: "missions" | "daily_sets" }>;
export type SongGoal = Extract<DeedGoal, { kind: "songs" }>;

/** Where "Go" next to a mission leads. */
export const MissionLink = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("songs"),
    songs: SongScope,
    difficulty: Schema.NullOr(Schema.Literals([0, 1, 2])),
  }),
  /** The songs of today's album, or today's song. Only daily missions have them. */
  Schema.Struct({ kind: Schema.Literal("songs_of_the_day") }),
  /** The limited packs are only in the shop while a limited theme is. Without one, both lead to the card packs. */
  Schema.Struct({
    kind: Schema.Literal("shop"),
    tab: Schema.Literals(["limited_packs", "card_packs"]),
  }),
  /** The player's cards, where they power them up. */
  Schema.Struct({ kind: Schema.Literal("cards") }),
]);
export type MissionLink = typeof MissionLink.Type;

/** Stands in the text of a mission for how often it has to be done, which changes with missions that count others. */
export const COUNT = "{count}";
/** Stand in the text of a daily mission for what the server picked that day. */
export const TODAYS_GROUP = "{group}";
export const TODAYS_SONG = "{song}";

const ANY_MISSION = {
  /** Never used again, because the progress of players belongs to it. */
  code: Schema.Int,
  title: EventText,
  text: EventText,
  /** Null for missions without a button, such as those that count others. */
  link: Schema.NullOr(MissionLink),
};
const MISSION = { ...ANY_MISSION, reward: Prize };

/** A mission of a star pass gives points for the pass. */
export const PassMission = Schema.Struct({
  ...ANY_MISSION,
  goal: PassGoal,
  points: between(1, 10_000),
});
export type PassMission = typeof PassMission.Type;

export const EventMission = Schema.Struct({ ...MISSION, goal: EventGoal });
export type EventMission = typeof EventMission.Type;

export const MissionTab = Schema.Struct({
  title: EventText,
  /** Above its missions. */
  description: EventText,
  background: PicturePath,
  missions: Schema.Array(EventMission).check(Schema.isMinLength(1)),
});
export type MissionTab = typeof MissionTab.Type;

/** A page with tabs full of missions, which is open for some days. */
export const MissionEvent = Schema.Struct({
  kind: Schema.Literal("missions"),
  code: Schema.Int,
  name: EventText,
  /** In the list of events. */
  help: EventText,
  /** In the list of events and above the missions. The game adds its language to the names of the first three. */
  banner: PicturePath,
  /** Below the missions, and alone on the last page. It mostly shows the best reward. */
  footer: PicturePath,
  /** Behind everything. */
  backdrop: PicturePath,
  /** The name of the last page. */
  footerTitle: EventText,
  tabs: Schema.Array(MissionTab).check(Schema.isMinLength(1)),
});
export type MissionEvent = typeof MissionEvent.Type;

/** What the game's memory has room for, and what still fits on a phone. */
export const MOST_TABS = 10;
export const MOST_MISSIONS = 200;

const isAboutEvent = ({ goal }: EventMission): boolean =>
  goal.kind === "missions" && goal.of === "event";

/** The missions that one of them counts, if it counts others. */
export const countedMissions = (
  goal: Extract<EventGoal, { kind: "missions" }>,
  tab: MissionTab,
  { tabs }: Pick<MissionEvent, "tabs">,
): ReadonlyArray<EventMission> =>
  goal.of === "tab"
    ? tab.missions.filter((mission) => mission.goal.kind !== "missions")
    : tabs.flatMap(({ missions }) => missions).filter((mission) => !isAboutEvent(mission));

const countOf = (goal: EventGoal, tab: MissionTab, event: Pick<MissionEvent, "tabs">): number => {
  if (goal.kind !== "missions") return goal.count;
  // One that counts nothing would be finished before it starts
  return goal.count === "all" ? Math.max(countedMissions(goal, tab, event).length, 1) : goal.count;
};

/** All missions of an event with the number of their tab, counted from 1, and how often each has to be done. */
export const missionsIn = (event: Pick<MissionEvent, "tabs">) =>
  event.tabs.flatMap((tab, index) =>
    tab.missions.map((mission) => ({
      mission,
      tab: index + 1,
      count: countOf(mission.goal, tab, event),
    })),
  );

const REGULAR = {
  ...MISSION,
  /** Always there, or in the pool, from which the server picks some for each day or week. */
  use: Schema.Literals(["always", "pool"]),
};

export const DailyMission = Schema.Struct({
  ...REGULAR,
  period: Schema.Literal("daily"),
  goal: DailyGoal,
});
export const WeeklyMission = Schema.Struct({
  ...REGULAR,
  period: Schema.Literal("weekly"),
  goal: WeeklyGoal,
});

/** A mission that starts again every day or every week. */
export const RegularMission = Schema.Union([DailyMission, WeeklyMission]);
export type RegularMission = typeof RegularMission.Type;
export type MissionPeriod = RegularMission["period"];

/** How many missions the server picks from the pool. */
export const MissionPool = Schema.Struct({ daily: between(0, 20), weekly: between(0, 20) });
export type MissionPool = typeof MissionPool.Type;

/** The first number for missions from the admin panel. The game keeps them in 16 bits, like those of events. */
export const FIRST_NEW_MISSION = 10_001;
export const LAST_MISSION = 32_767;
