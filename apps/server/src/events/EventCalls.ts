import { Effect, Schema } from "effect";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { Collecting, type Opening } from "./Collecting.ts";

/** The game's numbers for the ways to open a box, which it counts from 5. */
const OPENINGS = {
  5: "normal",
  6: "premium_free",
  7: "premium_for_items",
  8: "premium_for_diamonds",
} as const satisfies Record<number, Opening>;

export const eventCalls = [
  /** What the player has collected and when they opened boxes. The client works out the wait from it. */
  playerCall(
    "Promotion.getCollectEventInfo",
    [Schema.Int],
    Effect.fnUntraced(function* ([code]) {
      const { id } = yield* CurrentPlayer;
      const progress = yield* (yield* Collecting).status(id, code);
      return reply({
        ticketCount: progress.items,
        normalCreatedAt: progress.normalOpenedAt?.getTime() ?? null,
        premiumCreatedAt: progress.premiumOpenedAt?.getTime() ?? null,
        premiumTodayCount: progress.openedToday,
      });
    }),
  ),

  /** Opens a box. The client takes the diamonds from its own copy of the balance. */
  playerTransaction(
    "Promotion.playGotcha",
    [Schema.Int, Schema.Literals([5, 6, 7, 8])],
    Effect.fnUntraced(function* ([code, box]) {
      const player = yield* LockedPlayer;
      const { received, items } = yield* (yield* Collecting).open(player, code, OPENINGS[box]);
      return reply({ receiveItem: received, ticketCount: items });
    }),
  ),
];
