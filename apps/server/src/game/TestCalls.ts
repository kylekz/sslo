import { Effect, Schema } from "effect";
import { AppConfig } from "../AppConfig.ts";
import { Cards } from "../cards/Cards.ts";
import { GRADE } from "../cards/grades.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { RewardItem } from "../economy/rewardView.ts";
import { Wallet } from "../economy/Wallet.ts";
import { LockedPlayer, playerTransaction, reply } from "./GameCall.ts";
import { GameCode, GameError, refuse } from "./GameError.ts";

const Amount = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 }));
const Grade = Schema.Literals([GRADE.C, GRADE.B, GRADE.A, GRADE.S, GRADE.R]);

const checkIsAllowed = Effect.gen(function* () {
  if (!(yield* AppConfig).testTools) return yield* refuse("the test tools are off");
});

/** Shortcuts for development. The original game has none of them, only one built with our own test tools. */
export const testCalls = [
  playerTransaction(
    "Test.grantDiamonds",
    [Amount],
    Effect.fnUntraced(function* ([amount]) {
      yield* checkIsAllowed;
      yield* (yield* Wallet).grant((yield* LockedPlayer).id, "diamond", amount, "test tools");
      return reply();
    }),
  ),

  /** Any card that the player's game knows, as a new one of level 1. Power-up cards only exist in one grade. */
  playerTransaction(
    "Test.grantCard",
    [Schema.Int, Grade],
    Effect.fnUntraced(function* ([cardCode, grade]) {
      yield* checkIsAllowed;
      const isPowerUp = (yield* Cards).isPowerUp(cardCode);
      if (
        !isPowerUp &&
        !(yield* (yield* LiveContent).knownCards).some(({ code }) => code === cardCode)
      )
        return yield* refuse(`there is no card ${cardCode}`);
      const rewards = yield* (yield* Rewards)
        .deliver(
          yield* LockedPlayer,
          "",
          {
            kind: "cards",
            item: isPowerUp ? RewardItem.PowerUpCards : RewardItem.SingleCards,
            cards: [{ cardCode, grade: isPowerUp ? GRADE.C : grade, level: 1 }],
          },
          "test tools",
        )
        .pipe(
          Effect.catchTag("NoRoom", () =>
            Effect.fail(new GameError({ code: GameCode.InventoryFull, reason: "no room" })),
          ),
        );
      return reply(rewards);
    }),
  ),
];
