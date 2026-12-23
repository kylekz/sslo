import { DateTime, Effect, Schema } from "effect";
import { LockedPlayer, playerCall, playerTransaction, reply } from "../game/GameCall.ts";
import { GameCode } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { Players } from "../players/Players.ts";
import { League } from "./League.ts";

export const leagueCalls = [
  playerTransaction(
    "LeagueWeekly.getRank",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* League).current(yield* LockedPlayer));
    }),
  ),
  playerTransaction(
    "LeagueWeekly.getReward",
    [],
    Effect.fnUntraced(function* () {
      const result = yield* (yield* League).claim(yield* LockedPlayer);
      // The class still changes, but the client has nothing to show for a week without a song
      if (result.reward.length === 0) return { code: GameCode.NoLeagueReward, ...reply() };
      // Offering a jump would need tickets, which are not sold
      return reply({ ...result, jumpedClass: result.updateClass });
    }),
  ),
  /** Headphones for overtaking someone. How many the original gave is not known. */
  playerCall("LeagueWeekly.takeLeagueGiftAll", [], () => Effect.succeed(reply([]))),

  playerCall(
    "Game.getUserInfo",
    [Schema.Int],
    Effect.fnUntraced(function* ([id]) {
      const player = yield* (yield* Players).find(id);
      return reply({ leagueInfo: yield* (yield* League).find(player), arenaInfo: null });
    }),
  ),

  /** The superstar league is closed, but the client still asks for it while logging in. */
  playerCall(
    "StarLeague.getRank",
    [],
    Effect.fnUntraced(function* () {
      const now = yield* KoreanTime.now;
      const { weekDay } = DateTime.toParts(now);
      return reply({
        yearWeek: KoreanTime.weekNumber(now),
        /** 1 for Monday to 7 for Sunday. */
        curDay: weekDay === 0 ? 7 : weekDay,
        rank: -1,
        totalScore: 0,
        rate: 0,
        isReceived: false,
        rankList: [],
      });
    }),
  ),
];
