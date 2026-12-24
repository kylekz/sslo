import { Schema } from "effect";
import { AttendanceCalendar } from "./calendars.ts";
import { KoreanMinute, momentOf } from "./koreanDays.ts";
import { MissionEvent } from "./missions.ts";
import { StarPass } from "./passes.ts";
import { BoxOption } from "./prizes.ts";
import { EventText } from "./texts.ts";

export { EventText } from "./texts.ts";

/** Where a picture is, below the address the game downloads its files from. */
const PicturePath = Schema.String;

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** Stands in the texts of an event for the days it runs, which are only known once it is on the schedule. */
export const PERIOD = "{period}";

const BoxContents = Schema.Array(BoxOption).check(Schema.isMinLength(1));

/** A box that players can open as often as they want. */
export const NormalBox = Schema.Struct({
  /** In collected items. */
  price: between(1, 10_000),
  contents: BoxContents,
});
export type NormalBox = typeof NormalBox.Type;

/** A better box, which is free from time to time. Opening it in any way starts the wait again. */
export const PremiumBox = Schema.Struct({
  /** What it costs in collected items, or in diamonds, while the free one is not ready. */
  price: between(1, 10_000),
  diamonds: between(1, 10_000),
  /** The wait for the next free one, which also ends at midnight in Korea. */
  hours: between(1, 24),
  /** How many a player can open a day, free or not. */
  perDay: between(1, 100),
  contents: BoxContents,
});
export type PremiumBox = typeof PremiumBox.Type;

/** Some notes of every song carry an item, and players open boxes with the ones they collect. */
export const CollectingEvent = Schema.Struct({
  kind: Schema.Literal("collecting"),
  code: Schema.Int,
  name: EventText,
  /** What players collect. */
  item: EventText,
  /** In the window with the boxes. */
  description: EventText,
  /** In the list of events. */
  help: EventText,
  itemPicture: PicturePath,
  /** Behind the boxes. */
  background: PicturePath,
  /** In the list of events. The game adds its language to the name of the file. */
  banner: PicturePath,
  normalBox: NormalBox,
  premiumBox: PremiumBox,
});
export type CollectingEvent = typeof CollectingEvent.Type;

/** Everything about an event but its dates. Each kind counts its codes for itself, as the game's tables do. */
export const GameEvent = Schema.Union([
  CollectingEvent,
  MissionEvent,
  StarPass,
  AttendanceCalendar,
]);
export type GameEvent = typeof GameEvent.Type;
export type EventKind = GameEvent["kind"];

export const EVENT_KINDS = [
  "collecting",
  "missions",
  "star_pass",
  "calendar",
] as const satisfies ReadonlyArray<EventKind>;

/** An event on the schedule. The same one can run several times, and players start each run with nothing. */
export const EventRun = Schema.Struct({
  /** Never used again, because the game and the progress of players know the run by it. */
  id: Schema.Int,
  kind: Schema.Literals(EVENT_KINDS),
  /** The code of the event. */
  event: Schema.Int,
  startsAt: KoreanMinute,
  endsAt: KoreanMinute,
});
export type EventRun = typeof EventRun.Type;

/** Above all numbers in the game's files. */
export const FIRST_NEW_EVENT = 10_001;

/** The game's number for a run. The game keeps it in 16 bits, and its own events end before 10,000. */
export const gameCodeOf = ({ id }: Pick<EventRun, "id">): number => FIRST_NEW_EVENT - 1 + id;

export const isRunning = (
  { startsAt, endsAt }: Pick<EventRun, "startsAt" | "endsAt">,
  time: number,
): boolean => momentOf(startsAt) <= time && time < momentOf(endsAt);

/**
 * The game only finds one collecting event. It can open several calendars, but stops at the second one if that has only
 * one day, and at the third one if that has two (`EventAttendanceAssist.OpenEventAttendancePopup`).
 */
const ONE_AT_A_TIME: ReadonlySet<EventKind> = new Set(["collecting", "calendar"]);

/**
 * Whether two runs cannot be on together, but would at some moment. The game shows any number of events with missions
 * and star passes, but the same one twice would only confuse.
 */
export const isClashing = (one: EventRun, other: EventRun): boolean =>
  one.kind === other.kind &&
  (ONE_AT_A_TIME.has(one.kind) || one.event === other.event) &&
  one.startsAt < other.endsAt &&
  other.startsAt < one.endsAt;

export const isRunOf = (
  { kind, event }: Pick<EventRun, "kind" | "event">,
  { kind: ofKind, code }: Pick<GameEvent, "kind" | "code">,
): boolean => kind === ofKind && event === code;

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const WEEKDAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
const KOREAN_WEEKDAYS = "일월화수목금토";

const partsOf = (minute: string) => {
  // Read as if Korea was at Greenwich, so that the parts are the Korean ones
  const date = new Date(`${minute}:00Z`);
  const [month, day, weekday] = [date.getUTCMonth(), date.getUTCDate(), date.getUTCDay()];
  return {
    english: `${MONTHS[month]} ${day} (${WEEKDAYS[weekday]})`,
    korean: `${month + 1}. ${day}. (${KOREAN_WEEKDAYS[weekday]})`,
    isMorning: date.getUTCHours() < 12,
    hour: date.getUTCHours() % 12 || 12,
    minutes: date.getUTCMinutes(),
  };
};

/** The days of a run in the words of the original game, such as "Dec 15 (Thu) ~ Jan 5 (Thu) 2 PM KST". */
export const describePeriod = ({ startsAt, endsAt }: Pick<EventRun, "startsAt" | "endsAt">) => {
  const from = partsOf(startsAt);
  const { english, korean, isMorning, hour, minutes } = partsOf(endsAt);
  const time = minutes === 0 ? `${hour}` : `${hour}:${`${minutes}`.padStart(2, "0")}`;
  const koreanTime = minutes === 0 ? `${hour}시` : `${hour}시 ${minutes}분`;
  return {
    english: `${from.english} ~ ${english} ${time} ${isMorning ? "AM" : "PM"} KST`,
    korean: `${from.korean} ~ ${korean} ${isMorning ? "오전" : "오후"} ${koreanTime}까지`,
  };
};
