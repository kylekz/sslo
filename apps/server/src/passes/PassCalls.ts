import { Effect, Schema } from "effect";
import { LockedPlayer, playerTransaction, reply } from "../game/GameCall.ts";
import { Missions } from "../missions/Missions.ts";
import { StarPasses } from "./StarPasses.ts";

export const passCalls = [
  playerTransaction(
    "StarPass.getPassStatus",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* StarPasses).status((yield* LockedPlayer).id));
    }),
  ),
  playerTransaction(
    "StarPass.getMissionList",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* Missions).listPasses((yield* LockedPlayer).id));
    }),
  ),
  playerTransaction(
    "StarPass.getMissionReward",
    [Schema.Int],
    Effect.fnUntraced(function* ([progressId]) {
      return reply(yield* (yield* StarPasses).claimMission(yield* LockedPlayer, progressId));
    }),
  ),
  playerTransaction(
    "StarPass.getTierReward",
    [Schema.Int, Schema.Boolean, Schema.Int],
    Effect.fnUntraced(function* ([level, isPremium, pass]) {
      const passes = yield* StarPasses;
      const player = yield* LockedPlayer;
      return reply({ reward: yield* passes.claimLevel(player, pass, level, isPremium) });
    }),
  ),
  playerTransaction(
    "StarPass.getTierRewardAll",
    [Schema.Int],
    Effect.fnUntraced(function* ([pass]) {
      return reply({ reward: yield* (yield* StarPasses).claimAll(yield* LockedPlayer, pass) });
    }),
  ),
  /** The client sends the level it wants to be on, and takes the diamonds from its own copy of the balance. */
  playerTransaction(
    "StarPass.buyTier",
    [Schema.Int, Schema.Int],
    Effect.fnUntraced(function* ([level, pass]) {
      const passes = yield* StarPasses;
      return reply({ starPassStatus: yield* passes.buyLevels(yield* LockedPlayer, pass, level) });
    }),
  ),
];
