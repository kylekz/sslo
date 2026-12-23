import { Clock, Effect, Schema } from "effect";
import { CurrentPlayer, LockedPlayer, playerCall, playerTransaction, reply } from "../game/GameCall.ts";
import { Attendance } from "./Attendance.ts";

/** The client models each day or reward as its own numbered flag, such as day1 to day31. */
const flags = (prefix: string, count: number, isSet: (number: number) => boolean) =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`${prefix}${index + 1}`, isSet(index + 1)]));

/** The only set of play time rewards. The client sends its number with every call. */
const PLAY_TIME_SET = Schema.Int;

export const attendanceCalls = [
  playerCall(
    "Attendance.getAttendanceInfo",
    [],
    Effect.fnUntraced(function* () {
      const { days, streak } = yield* (yield* Attendance).status((yield* CurrentPlayer).id);
      return reply({ ...flags("day", 31, (day) => days.has(day)), consecutiveCount: streak, replenishmentCount: 0 });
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
      return reply({ ...flags("isTakeReward", 6, (reward) => claimed.has(reward)), createdAt: yield* Clock.currentTimeMillis });
    }),
  ),
  playerTransaction(
    "Attendance.playtimeAttendance",
    [PLAY_TIME_SET, Schema.Int],
    Effect.fnUntraced(function* ([, number]) {
      return reply(yield* (yield* Attendance).claimPlayTime(yield* LockedPlayer, number));
    }),
  ),
  /** The client's own idea of the time played. We work it out ourselves when a reward is claimed. */
  playerCall("Account.savePlayTime", [], () => Effect.succeed(reply())),

  /** Gifts for new and returning players and for events have all ended. */
  playerCall("Attendance.getNewAndComebackAttendanceInfo", [], () => Effect.succeed(reply([]))),
  playerCall("Attendance.checkEventAttendanceInfo", [], () => Effect.succeed(reply([]))),
];
