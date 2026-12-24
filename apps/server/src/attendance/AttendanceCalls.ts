import { COMEBACK_GIFTS, MOST_CALENDAR_DAYS } from "@sslo/content/calendars";
import { Clock, Effect, Schema } from "effect";
import { CALENDAR_TYPE, COMEBACK } from "../content/calendarTables.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { Attendance } from "./Attendance.ts";
import { type CalendarKey, Calendars } from "./Calendars.ts";

/** The client models each day or reward as its own numbered flag, such as day1 to day31. */
const flags = (prefix: string, count: number, isSet: (number: number) => boolean) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`${prefix}${index + 1}`, isSet(index + 1)]),
  );

type Status = Effect.Success<ReturnType<Calendars["Service"]["open"]>>;

const calendarView = ({ taken, open, endsAt }: Status) => ({
  comebackAttendanceID: 0,
  ...flags("isTakeReward", MOST_CALENDAR_DAYS, (day) => taken.has(day)),
  // How many days are open, one after another. A missed day does not count against it
  consecutiveCount: open,
  endAt: endsAt,
  attendanceToken: 0,
});

/** The kind of a calendar and its number. The game would also ask for a kind for returning players, which has none. */
const CALENDAR = [
  Schema.Literals([CALENDAR_TYPE.event, CALENDAR_TYPE.welcome]),
  Schema.Int,
] as const;

const keyOf = (type: 0 | 1, group: number): CalendarKey =>
  type === CALENDAR_TYPE.event ? { kind: "event", gameCode: group } : { kind: "welcome" };

/** The only set of play time rewards. The client sends its number with every call. */
const PLAY_TIME_SET = Schema.Int;

export const attendanceCalls = [
  playerCall(
    "Attendance.getAttendanceInfo",
    [],
    Effect.fnUntraced(function* () {
      const { days, streak } = yield* (yield* Attendance).status((yield* CurrentPlayer).id);
      return reply({
        ...flags("day", 31, (day) => days.has(day)),
        consecutiveCount: streak,
        replenishmentCount: 0,
      });
    }),
  ),
  playerTransaction(
    "Attendance.checkAttendance",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* Attendance).attend(yield* LockedPlayer));
    }),
  ),

  playerCall(
    "Attendance.getPlayTimeAttendanceInfo",
    [],
    Effect.fnUntraced(function* () {
      const claimed = yield* (yield* Attendance).claimedPlayTime((yield* CurrentPlayer).id);
      return reply({
        ...flags("isTakeReward", 6, (reward) => claimed.has(reward)),
        createdAt: yield* Clock.currentTimeMillis,
      });
    }),
  ),
  playerTransaction(
    "Attendance.playtimeAttendance",
    [PLAY_TIME_SET, Schema.Int],
    Effect.fnUntraced(function* ([, number]) {
      return reply(yield* (yield* Attendance).claimPlayTime(yield* LockedPlayer, number));
    }),
  ),
  /** Sent when the player has kept the game open long enough for a reward. */
  playerTransaction(
    "Account.savePlayTime",
    [Schema.Int],
    Effect.fnUntraced(function* ([number]) {
      yield* (yield* Attendance).savePlayTime(yield* LockedPlayer, number);
      return reply();
    }),
  ),

  /** The calendar for new players, every time the lobby opens. The button for it only shows if there is one. */
  playerTransaction(
    "Attendance.getNewAndComebackAttendanceInfo",
    [],
    Effect.fnUntraced(function* () {
      const calendar = yield* (yield* Calendars).welcome(yield* LockedPlayer);
      return reply(calendar === undefined ? [] : [calendarView(calendar)]);
    }),
  ),
  /** Right after it, for the calendars of events. The game ignores the answer. */
  playerTransaction(
    "Attendance.checkEventAttendanceInfo",
    [],
    Effect.fnUntraced(function* () {
      yield* (yield* Calendars).attendEvents(yield* LockedPlayer);
      return reply([]);
    }),
  ),
  /** When the player opens the calendar of an event, and at midnight while it is open. */
  playerTransaction(
    "Attendance.getEventAttendanceInfo",
    CALENDAR,
    Effect.fnUntraced(function* ([type, group]) {
      const calendars = yield* Calendars;
      return reply(calendarView(yield* calendars.open(yield* LockedPlayer, keyOf(type, group))));
    }),
  ),
  playerTransaction(
    "Attendance.newAndComebackAttendance",
    [...CALENDAR, Schema.Int],
    Effect.fnUntraced(function* ([type, group, day]) {
      const calendars = yield* Calendars;
      return reply(yield* calendars.claim(yield* LockedPlayer, keyOf(type, group), day));
    }),
  ),
  /** The gift of the day for a returning player. The lobby asks for it by itself after the push at login. */
  playerTransaction(
    "Attendance.comebackAttendanceGetAndTake",
    [],
    Effect.fnUntraced(function* () {
      const { number, endsAt, given } = yield* (yield* Calendars).claimComeback(
        yield* LockedPlayer,
      );
      return reply({
        status: {
          comebackAttendanceID: COMEBACK,
          ...flags("isTakeReward", COMEBACK_GIFTS, (day) => day <= number),
          endAt: endsAt,
        },
        take: given,
      });
    }),
  ),
];
