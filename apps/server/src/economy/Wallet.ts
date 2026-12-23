import { eq, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { Database } from "../db/Database.ts";
import { ledger, players } from "../db/schema.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { refill } from "./headphones.ts";

export type Currency = (typeof ledger.$inferSelect)["currency"];

const COLUMNS = {
  diamond: { paid: "diamondPaid", free: "diamondFree" },
  rhythm_point: { paid: "rhythmPointPaid", free: "rhythmPointFree" },
  headphone: { paid: "headphonePaid", free: "headphoneFree" },
} as const;

export class InsufficientFunds extends Schema.TaggedError<InsufficientFunds>()("InsufficientFunds", {
  currency: Schema.Literals(["diamond", "rhythm_point", "headphone"]),
}) {}

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  const change = Effect.fnUntraced(function* (
    playerId: number,
    currency: Currency,
    amount: { readonly paid: number; readonly free: number },
    reason: string,
  ) {
    const { paid, free } = COLUMNS[currency];
    yield* db
      .update(players)
      .set({ [paid]: sql`${players[paid]} + ${amount.paid}`, [free]: sql`${players[free]} + ${amount.free}` })
      .where(eq(players.id, playerId));
    yield* db.insert(ledger).values({ playerId, currency, paidChange: amount.paid, freeChange: amount.free, reason });
  }, Effect.orDie);

  /** Takes paid currency first, which is the order the client uses for its own copy of the balance. */
  const spend = Effect.fn("Wallet.spend")(function* (player: Player, currency: Currency, amount: number, reason: string) {
    const { paid, free } = COLUMNS[currency];
    if (player[paid] + player[free] < amount) return yield* new InsufficientFunds({ currency });
    const fromPaid = Math.min(player[paid], amount);
    yield* change(player.id, currency, { paid: -fromPaid, free: fromPaid - amount }, reason);
  });

  /** Spends in the shop, which tells the player what they are short of. Other screens cannot handle these codes. */
  const charge = (player: Player, currency: Currency, amount: number, reason: string) =>
    Effect.mapError(spend(player, currency, amount, reason), () => {
      const code = currency === "diamond" ? GameCode.NotEnoughDiamonds : GameCode.NotEnoughRhythmPoints;
      return new GameError({ code, reason: `not enough for ${reason}` });
    });

  /** Everything the server gives away is free currency. */
  const grant = Effect.fn("Wallet.grant")((playerId: number, currency: Currency, amount: number, reason: string) =>
    change(playerId, currency, { paid: 0, free: amount }, reason),
  );

  /** Adds the headphones that refilled since the last time, and returns the player as they are now. */
  const refillHeadphones = Effect.fn("Wallet.refillHeadphones")(function* (player: Player) {
    const { gained, chargedAt } = refill(player, DateTime.toDateUtc(yield* DateTime.now));
    if (gained > 0) yield* grant(player.id, "headphone", gained, "refill");
    yield* db.update(players).set({ headphoneChargedAt: chargedAt }).where(eq(players.id, player.id)).pipe(Effect.orDie);
    return { ...player, headphoneFree: player.headphoneFree + gained, headphoneChargedAt: chargedAt };
  });

  return { spend, charge, grant, refillHeadphones };
});

/** Changes balances. Callers must hold the player's row, which every player transaction does. */
export class Wallet extends Context.Service<Wallet, Effect.Success<typeof make>>()("@sslo/server/economy/Wallet") {
  static readonly layer = Layer.effect(Wallet, make);
}
