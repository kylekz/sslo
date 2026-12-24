import type { Difficulty, Grade } from "@sslo/database/types";
import { Context, Effect, Ref } from "effect";

type CardInHand = { readonly cardCode: number; readonly grade: Grade };

/** Something a player did that missions may count. */
export type Deed =
  | {
      readonly kind: "song_cleared";
      readonly songCode: number;
      readonly groupCode: number;
      readonly difficulty: Difficulty;
      readonly score: number;
      /** Also counts notes that are missing in the result. */
      readonly misses: number;
      readonly goods: number;
      readonly superPerfects: number;
      readonly isFullCombo: boolean;
    }
  | {
      readonly kind: "cards_received";
      readonly cards: ReadonlyArray<CardInHand>;
      /** Whether it was made by merging two of a lower grade. */
      readonly isUpgrade: boolean;
    }
  | {
      readonly kind: "card_powered_up";
      /** As it was before. */
      readonly card: CardInHand;
      /** Each card that is used up is one. */
      readonly attempts: number;
      readonly successes: number;
    }
  | { readonly kind: "cards_bought"; readonly count: number }
  | { readonly kind: "attended" };

/**
 * Collects what a player does while a call runs. Any service can add something without knowing about missions, which
 * count all of it at the end of the call.
 */
export class Deeds extends Context.Service<Deeds, Ref.Ref<ReadonlyArray<Deed>>>()(
  "@sslo/server/missions/Deeds",
) {}

export const did = (deed: Deed): Effect.Effect<void, never, Deeds> =>
  Effect.flatMap(Deeds, (deeds) => Ref.update(deeds, (done) => [...done, deed]));
