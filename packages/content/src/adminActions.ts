import { Schema } from "effect";
import type { StoreItem } from "./catalogChanges.ts";
import type { ContentChange } from "./changes.ts";
import { Prize } from "./prizes.ts";

const amount = (maximum: number) => Schema.Int.check(Schema.isBetween({ minimum: 0, maximum }));

/** Each one becomes a message of its own. */
export const MOST_PRIZES = 20;

/** What an admin can put into a gift. The limits only catch a zero too many. */
export const GiftItems = Schema.Struct({
  diamonds: amount(100_000),
  rhythmPoints: amount(10_000_000),
  headphones: amount(10_000),
  themeChangers: amount(100),
  /** Everything else. Missing in the log of gifts from before there was more. */
  prizes: Schema.optionalKey(Schema.Array(Prize).check(Schema.isMaxLength(MOST_PRIZES))),
});
export type GiftItems = typeof GiftItems.Type;

/** Something an admin did, as the activity page shows it. */
export type AdminAction =
  | { readonly kind: "content_changed"; readonly changes: ReadonlyArray<ContentChange> }
  | { readonly kind: "draft_discarded"; readonly changes: ReadonlyArray<ContentChange> }
  | {
      readonly kind: "published";
      readonly revision: number;
      readonly changes: ReadonlyArray<ContentChange>;
    }
  | {
      /** Something players can collect, or a part of it. */
      readonly kind: "catalog_changed";
      readonly change: "created" | "changed" | "deleted" | "released" | "held_back";
      readonly subject:
        "theme" | "group" | "artist" | "card_edges" | "song" | "event" | "mission" | StoreItem;
      readonly name: string;
    }
  | {
      readonly kind: "gift_sent";
      /** How many players got it, or null for a gift to a single one. */
      readonly players: number | null;
      readonly items: GiftItems;
      readonly subject: string;
      readonly message: string;
      readonly days: number;
    };
