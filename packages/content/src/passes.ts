import { Schema } from "effect";
import type { EventRun } from "./events.ts";
import { dayAt, daysBetween, momentOf } from "./koreanDays.ts";
import { PassMission } from "./missions.ts";
import { Prize } from "./prizes.ts";
import { EventText } from "./texts.ts";

/** Where a picture is, below the address the game downloads its files from. */
const PicturePath = Schema.String;

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** The game keeps the points of a player in 16 bits. */
export const MOST_POINTS = 32_767;
export const MOST_LEVELS = 100;
/** The game has no more tabs for weekly missions. */
export const MOST_WEEKS = 4;
export const DAYS_IN_WEEK = 7;
/** What fits on a phone without much scrolling. */
export const MOST_PASS_MISSIONS = 20;

/** Whoever buys the premium pass is at this level at once, as in the original game. */
export const PREMIUM_LEVEL = 10;

export const PassLevel = Schema.Struct({
  /** What it takes from here to the next level. After the last one, points only fill the bar. */
  points: between(1, 10_000),
  /** Null for a level that only has something for owners of the premium pass. */
  free: Schema.NullOr(Prize),
  premium: Prize,
  /** Shows the premium reward next to the levels, until the player is there. */
  preview: Schema.NullOr(PicturePath),
});
export type PassLevel = typeof PassLevel.Type;

/** The points that fill the bar of the last level. */
export const allPoints = (levels: ReadonlyArray<Pick<PassLevel, "points">>): number =>
  levels.reduce((sum, { points }) => sum + points, 0);

const Missions = Schema.Array(PassMission).check(Schema.isMaxLength(MOST_PASS_MISSIONS));

/** Missions give points, points give levels, and each level has rewards. */
export const StarPass = Schema.Struct({
  kind: Schema.Literal("star_pass"),
  code: Schema.Int,
  name: EventText,
  /** In the list of events. */
  help: EventText,
  /** In the list of events. The game adds its language to the names of all pictures here. */
  banner: PicturePath,
  /** The best reward. It is next to the levels where none of them has a preview of its own. */
  preview: PicturePath,
  /** For the premium pass in the shop. The panel draws one when a pass without it goes on the schedule. */
  shopPicture: Schema.NullOr(PicturePath),
  /** In diamonds. */
  levelPrice: between(1, 10_000),
  premiumPrice: between(1, 100_000),
  /** Players start on the first one. */
  levels: Schema.Array(PassLevel).check(
    Schema.isMinLength(2),
    Schema.isMaxLength(MOST_LEVELS),
    Schema.makeFilter((levels) => allPoints(levels) <= MOST_POINTS),
  ),
  /** The missions of each weekday, from Sunday on. They come back every week. The game cannot do without any. */
  daily: Schema.Array(Missions).check(
    Schema.isMinLength(DAYS_IN_WEEK),
    Schema.isMaxLength(DAYS_IN_WEEK),
    Schema.makeFilter((days) => days.some((missions) => missions.length > 0)),
  ),
  /** The missions of each week of the pass. They stay until it ends. */
  weekly: Schema.Array(Missions.check(Schema.isMinLength(1))).check(Schema.isMaxLength(MOST_WEEKS)),
});
export type StarPass = typeof StarPass.Type;

/** When a mission is there: on one weekday, from 0 for Sunday, or from one week of the pass on, counted from 1. */
export type PassTime =
  | { readonly kind: "day"; readonly weekday: number }
  | { readonly kind: "week"; readonly week: number };

/** All missions in the order that the game gets them. */
export const passMissions = <Mission>({
  daily,
  weekly,
}: {
  readonly daily: ReadonlyArray<ReadonlyArray<Mission>>;
  readonly weekly: ReadonlyArray<ReadonlyArray<Mission>>;
}): ReadonlyArray<{ readonly mission: Mission; readonly time: PassTime }> => [
  ...daily.flatMap((missions, weekday) =>
    missions.map((mission) => ({ mission, time: { kind: "day", weekday } as const })),
  ),
  ...weekly.flatMap((missions, index) =>
    missions.map((mission) => ({ mission, time: { kind: "week", week: index + 1 } as const })),
  ),
];

/** The weekday of a date, from 0 for Sunday like in the game. */
export const weekdayOf = (day: string): number => new Date(day).getUTCDay();

/** The week of a pass that a Korean date is in, counted from 1. Weeks change on the weekday that the pass began on. */
export const weekOfPass = ({ startsAt }: Pick<EventRun, "startsAt">, day: string): number =>
  Math.floor(daysBetween(dayAt(momentOf(startsAt)), day) / DAYS_IN_WEEK) + 1;

/** The points it takes to be on each level, starting with none for the first one. */
export const thresholdsOf = (
  levels: ReadonlyArray<Pick<PassLevel, "points">>,
): ReadonlyArray<number> => levels.map((_, index) => allPoints(levels.slice(0, index)));

/** The level that a player is on with these points, counted from 1. */
export const levelAt = (levels: ReadonlyArray<Pick<PassLevel, "points">>, points: number): number =>
  thresholdsOf(levels).filter((threshold) => threshold <= points).length;

type Points = { readonly points: number };
type PassPoints = {
  readonly levels: ReadonlyArray<Pick<PassLevel, "points">>;
  readonly daily: ReadonlyArray<ReadonlyArray<Points>>;
  readonly weekly: ReadonlyArray<ReadonlyArray<Points>>;
};

/** The points that all missions can give, up to each of these days of a pass that begins on some weekday. */
const pointsByDay = ({ daily, weekly }: PassPoints, firstWeekday: number, days: number) => {
  let sum = 0;
  return Array.from({ length: days }, (_, index) => {
    const isNewWeek = index % DAYS_IN_WEEK === 0;
    const missions = [
      ...(daily[(firstWeekday + index) % DAYS_IN_WEEK] ?? []),
      ...(isNewWeek ? (weekly[index / DAYS_IN_WEEK] ?? []) : []),
    ];
    return (sum += allPoints(missions));
  });
};

/** The points that players can get from the missions if they finish all of them. */
export const pointsInRun = (
  pass: PassPoints,
  { startsAt, endsAt }: Pick<EventRun, "startsAt" | "endsAt">,
): number => {
  const first = dayAt(momentOf(startsAt));
  const days = daysBetween(first, dayAt(momentOf(endsAt) - 1)) + 1;
  return pointsByDay(pass, weekdayOf(first), days).at(-1) ?? 0;
};

/** What it takes to be on the last level, where the last rewards are. */
export const pointsForAll = (levels: PassPoints["levels"]): number =>
  thresholdsOf(levels).at(-1) ?? 0;

/**
 * How many days it takes to reach the last level with all missions, whatever weekday the pass begins on. Undefined if
 * even the longest pass with weekly missions is too short.
 */
export const daysToFinish = (pass: PassPoints): number | undefined => {
  const needed = pointsForAll(pass.levels);
  const slowest = Math.max(
    ...Array.from({ length: DAYS_IN_WEEK }, (_, weekday) => {
      const days = pointsByDay(pass, weekday, MOST_WEEKS * DAYS_IN_WEEK);
      const last = days.findIndex((points) => points >= needed);
      return last === -1 ? Infinity : last + 1;
    }),
  );
  return Number.isFinite(slowest) ? slowest : undefined;
};
