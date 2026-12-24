import { Effect, Schema } from "effect";
import { LockedPlayer, playerCall, playerTransaction, reply } from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Missions } from "./Missions.ts";

export const missionCalls = [
  playerTransaction(
    "Mission.getMissionList",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* Missions).list((yield* LockedPlayer).id));
    }),
  ),
  playerTransaction(
    "Mission.getMissionReward",
    [Schema.Int],
    Effect.fnUntraced(function* ([progressId]) {
      return reply({ reward: yield* (yield* Missions).claim(yield* LockedPlayer, progressId) });
    }),
  ),

  playerTransaction(
    "Mission.getEventMissionList",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* Missions).listEvents((yield* LockedPlayer).id));
    }),
  ),
  playerCall("Mission.getContentMissionList", [], () => Effect.succeed(reply([]))),
  /** An empty list would leave the client waiting forever, so it has to be told that there is no pass. */
  playerCall("StarPass.getPassStatus", [], () =>
    Effect.fail(new GameError({ code: GameCode.NoStarPass, reason: "no pass is running" })),
  ),
];
