import { Effect, Schema } from "effect";
import { AppConfig } from "../AppConfig.ts";
import { Wallet } from "../economy/Wallet.ts";
import { CurrentPlayer, playerTransaction, reply } from "./GameCall.ts";
import { refuse } from "./GameError.ts";

const Amount = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 }));

/** Shortcuts for development. The original game has none of them, only one built with our own test tools. */
export const testCalls = [
  playerTransaction(
    "Test.grantDiamonds",
    [Amount],
    Effect.fnUntraced(function* ([amount]) {
      if (!(yield* AppConfig).testTools) return yield* refuse("the test tools are off");
      yield* (yield* Wallet).grant((yield* CurrentPlayer).id, "diamond", amount, "test tools");
      return reply();
    }),
  ),
];
