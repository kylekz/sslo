import { eq, sql } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Database } from "../db/Database.ts";
import { players } from "../db/schema.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { Cards } from "./Cards.ts";

const BASE_SLOTS = 200;

/** The most cards the client sells at once. */
export const SELL_LIMIT = 100;

/** How many cards a player can own, including the ones in decks. */
export const inventoryLimit = (player: Player): number => BASE_SLOTS + player.cardSlotsBought + player.cardSlotsGranted;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const cards = yield* Cards;

  /** Each expansion costs more than the last, until the table runs out. */
  const expand = Effect.fn("Inventory.expand")(function* (player: Player) {
    const step = catalog.inventoryExpansions.values().find((row) => row.currentExpandCount === player.cardSlotsBought);
    if (step === undefined) {
      return yield* new GameError({ code: GameCode.ProductMissing, reason: "no more slots to buy" });
    }
    yield* wallet.charge(player, "diamond", step.price, `slots:${step.code}`);
    yield* db
      .update(players)
      .set({ cardSlotsBought: sql`${players.cardSlotsBought} + ${step.quantity}` })
      .where(eq(players.id, player.id))
      .pipe(Effect.orDie);
  });

  /** Sells all of the cards or none. The client has already worked out the total, so a part would leave it wrong. */
  const sell = Effect.fn("Inventory.sell")(function* (player: Player, ids: ReadonlyArray<number>) {
    const sold = yield* cards.findSpendable(player, ids);
    if (sold.some((card) => cards.isPowerUp(card.cardCode))) {
      return yield* new GameError({ code: GameCode.Generic, reason: "power-up cards cannot be sold" });
    }
    const total = sold.reduce((sum, card) => sum + (catalog.sellPrices.get(card.grade)?.price ?? 0), 0);
    yield* cards.remove(ids);
    yield* wallet.grant(player.id, "rhythm_point", total, `sell:${ids.join(",")}`);
  });

  return { expand, sell };
});

export class Inventory extends Context.Service<Inventory, Effect.Success<typeof make>>()("@sslo/server/cards/Inventory") {
  static readonly layer = Layer.effect(Inventory, make);
}
