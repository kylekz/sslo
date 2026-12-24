import { Schema } from "effect";
import { addDays, dayAt, daysBetween, momentOf, startOfDay } from "./koreanDays.ts";
import { CalendarPrize, type PackKind, type PackSize } from "./prizes.ts";
import { EventText } from "./texts.ts";

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** What the window of the game has room for. */
export const MOST_CALENDAR_DAYS = 30;
export const MOST_IN_CALENDAR_DAY = 5;

/** Everything a player gets for one day. */
export const CalendarDay = Schema.Array(CalendarPrize).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MOST_IN_CALENDAR_DAY),
);
export type CalendarDay = typeof CalendarDay.Type;

const CalendarDays = Schema.Array(CalendarDay).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MOST_CALENDAR_DAYS),
);

/**
 * Gifts for coming back every day of an event. Each day that a player is there opens the next one, so a day they miss
 * only costs time, and an open gift can wait until the event ends.
 */
export const AttendanceCalendar = Schema.Struct({
  kind: Schema.Literal("calendar"),
  code: Schema.Int,
  name: EventText,
  /** Above the days. */
  description: EventText,
  /** Behind the question mark. */
  help: EventText,
  days: CalendarDays,
});
export type AttendanceCalendar = typeof AttendanceCalendar.Type;

/** The same for new players, for some days after they signed up. */
export const WelcomeCalendar = Schema.Struct({
  isOn: Schema.Boolean,
  /** How many days in Korea it is open, starting with the one that the player signed up on. */
  lasts: between(1, 365),
  days: CalendarDays,
}).check(
  // Otherwise nobody could get the last gift
  Schema.makeFilter(({ lasts, days }) => days.length <= lasts),
);
export type WelcomeCalendar = typeof WelcomeCalendar.Type;

/** The game has seven places for them. */
export const COMEBACK_GIFTS = 7;

/** One gift a day for players who return after a long time. */
export const Comeback = Schema.Struct({
  isOn: Schema.Boolean,
  /** How many days they must have been away. */
  daysAway: between(2, 365),
  gifts: Schema.Array(CalendarPrize).check(
    Schema.isMinLength(COMEBACK_GIFTS),
    Schema.isMaxLength(COMEBACK_GIFTS),
  ),
});
export type Comeback = typeof Comeback.Type;

/** How many days in Korea returning players have for their gifts. Our choice, twice as many as there are gifts. */
export const COMEBACK_LASTS = 14;

/** The moment that something ends which lasts for some days in Korea, counting the day it began. */
export const endAfterDays = (from: Date, days: number): number =>
  startOfDay(addDays(dayAt(from.getTime()), days));

/** On how many days in Korea a run is on, which is how many days of a calendar players can open. */
export const daysOfRun = ({ startsAt, endsAt }: { startsAt: string; endsAt: string }): number =>
  daysBetween(dayAt(momentOf(startsAt)), dayAt(momentOf(endsAt) - 1)) + 1;

const diamonds = (quantity: number): CalendarPrize => ({
  kind: "currency",
  currency: "diamond",
  quantity,
});
const rhythmPoints = (quantity: number): CalendarPrize => ({
  kind: "currency",
  currency: "rhythm_point",
  quantity,
});
const pack = (kind: PackKind, size: PackSize): CalendarPrize => ({
  kind: "pack",
  pack: kind,
  pool: { kind: "regular" },
  size,
});

/** The gifts of the original game. They are off until staff switch them on. */
export const ORIGINAL_WELCOME: WelcomeCalendar = {
  isOn: false,
  lasts: 14,
  days: [
    [{ kind: "single_cards", pool: { kind: "regular" }, grade: 3, isPrism: false, quantity: 1 }],
    [rhythmPoints(10_000)],
    [pack("normal", 10)],
    [pack("premium", 5)],
    [rhythmPoints(20_000)],
    [pack("premium", 10)],
    [diamonds(100)],
  ],
};

/** How long players had to be away in the original game is not known. */
export const ORIGINAL_COMEBACK: Comeback = {
  isOn: false,
  daysAway: 30,
  gifts: [
    pack("premium", 5),
    diamonds(50),
    rhythmPoints(25_000),
    pack("premium", 5),
    diamonds(50),
    rhythmPoints(25_000),
    pack("premium", 10),
  ],
};
