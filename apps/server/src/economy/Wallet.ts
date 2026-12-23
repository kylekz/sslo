import { Database } from "@sslo/database/Database";
import { ledger, players } from "@sslo/database/schema";
import type { Currency } from "@sslo/database/types";
import { eq, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { refill } from "./headphones.ts";

const COLUMNS = {
  diamond: "diamonds",
  rhythm_point: "rhythmPoints",
  headphone: "headphones",
} as const;

export class InsufficientFunds extends Schema.TaggedError<InsufficientFunds>()(
  "InsufficientFunds",
  {
    currency: Schema.Literals(["diamond", "rhythm_point", "headphone"]),
  },
) {}

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  const change = Effect.fnUntraced(function* (
    playerId: number,
    currency: Currency,
    amount: number,
    reason: string,
  ) {
    if (amount === 0) return;
    const column = COLUMNS[currency];
    yield* db
      .update(players)
      .set({ [column]: sql`${players[column]} + ${amount}` })
      .where(eq(players.id, playerId));
    const createdAt = DateTime.toDateUtc(yield* DateTime.now);
    yield* db.insert(ledger).values({ playerId, currency, change: amount, reason, createdAt });
  }, Effect.orDie);

  const spend = Effect.fn("Wallet.spend")(function* (
    player: Player,
    currency: Currency,
    amount: number,
    reason: string,
  ) {
    if (player[COLUMNS[currency]] < amount) return yield* new InsufficientFunds({ currency });
    yield* change(player.id, currency, -amount, reason);
  });

  /** Spends in the shop, which tells the player what they are short of. Other screens cannot handle these codes. */
  const charge = (player: Player, currency: Currency, amount: number, reason: string) =>
    Effect.mapError(spend(player, currency, amount, reason), () => {
      const code =
        currency === "diamond" ? GameCode.NotEnoughDiamonds : GameCode.NotEnoughRhythmPoints;
      return new GameError({ code, reason: `not enough for ${reason}` });
    });

  /**
   * Adds the headphones that refilled since the last time, and returns the player as they are now. It reads the player
   * again, because an earlier part of the same call may have changed them.
   */
  const refillHeadphones = Effect.fn("Wallet.refillHeadphones")(function* (playerId: number) {
    const [player] = yield* db.select().from(players).where(eq(players.id, playerId));
    if (player === undefined) return yield* Effect.die(`player ${playerId} does not exist`);
    const { gained, chargedAt } = refill(player, DateTime.toDateUtc(yield* DateTime.now));
    yield* change(playerId, "headphone", gained, "refill");
    yield* db
      .update(players)
      .set({ headphoneChargedAt: chargedAt })
      .where(eq(players.id, playerId));
    return { ...player, headphones: player.headphones + gained, headphoneChargedAt: chargedAt };
  }, Effect.orDie);

  const grant = Effect.fn("Wallet.grant")(function* (
    playerId: number,
    currency: Currency,
    amount: number,
    reason: string,
  ) {
    // More than the limit stops the refill, so headphones that were already earned have to be added first
    if (currency === "headphone") yield* refillHeadphones(playerId);
    yield* change(playerId, currency, amount, reason);
  });

  return { spend, charge, grant, refillHeadphones };
});

/** Changes balances. Callers must hold the player's row, which every player transaction does. */
export class Wallet extends Context.Service<Wallet, Effect.Success<typeof make>>()(
  "@sslo/server/economy/Wallet",
) {
  static readonly layer = Layer.effect(Wallet, make);
}
