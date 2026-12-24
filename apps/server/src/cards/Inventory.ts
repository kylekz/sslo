import { players } from "@sslo/database/schema";
import { sql } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import { type Player, Players } from "../players/Players.ts";
import { Cards } from "./Cards.ts";

/** The most cards the client sells at once. */
export const SELL_LIMIT = 100;

const make = Effect.gen(function* () {
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const cards = yield* Cards;
  const accounts = yield* Players;

  /** Each expansion costs more than the last, until the table runs out. */
  const expand = Effect.fn("Inventory.expand")(function* (player: Player) {
    const step = catalog.inventoryExpansions
      .values()
      .find((row) => row.currentExpandCount === player.cardSlotsBought);
    if (step === undefined) {
      return yield* new GameError({
        code: GameCode.ProductMissing,
        reason: "no more slots to buy",
      });
    }
    yield* wallet.charge(player, "diamond", step.price, `slots:${step.code}`);
    yield* accounts.update(player.id, {
      cardSlotsBought: sql`${players.cardSlotsBought} + ${step.quantity}`,
    });
  });

  /** Sells all of the cards or none. The client has already worked out the total, so a part would leave it wrong. */
  const sell = Effect.fn("Inventory.sell")(function* (player: Player, ids: ReadonlyArray<number>) {
    const sold = yield* cards.findSpendable(player, ids);
    if (sold.some((card) => cards.isPowerUp(card.cardCode)))
      return yield* refuse("power-up cards cannot be sold");
    const total = sold.reduce(
      (sum, card) => sum + (catalog.sellPrices.get(card.grade)?.price ?? 0),
      0,
    );
    yield* cards.remove(ids);
    yield* wallet.grant(player.id, "rhythm_point", total, `sell:${ids.join(",")}`);
  });

  return { expand, sell };
});

export class Inventory extends Context.Service<Inventory, Effect.Success<typeof make>>()(
  "@sslo/server/cards/Inventory",
) {
  static readonly layer = Layer.effect(Inventory, make);
}
