import type { currency, seed } from "./schema.ts";

/** The client's numbers for grades C, B, A, S and R. */
export type Grade = 0 | 1 | 2 | 3 | 4;

/** The client's numbers for easy, normal and hard. */
export type Difficulty = 0 | 1 | 2;

export type Stars = 1 | 2 | 3;

/** The equipped cards of a song's group, as they were when it started. */
export type Deck = ReadonlyArray<{
  readonly cardId: number;
  readonly cardCode: number;
  readonly grade: number;
  readonly level: number;
  readonly score: number;
}>;

export type NewCard = { readonly cardCode: number; readonly grade: Grade; readonly level: number };

export type Currency = (typeof currency.enumValues)[number];

export type Seed = (typeof seed.enumValues)[number];

/** Exactly what a player receives. */
export type Gift =
  | { readonly kind: "currency"; readonly currency: Currency; readonly quantity: number }
  | { readonly kind: "theme_changer"; readonly quantity: number }
  | { readonly kind: "cards"; readonly item: number; readonly cards: ReadonlyArray<NewCard> };

export type GradeOdds = ReadonlyArray<{ readonly grade: Grade; readonly weight: number }>;

export type PackOdds = {
  readonly grades: GradeOdds;
  /** Each card has this chance, in percent, of being the prism version. */
  readonly prismPercent: number;
};

/** What was drawn and at which odds: a pack, cards of a fixed grade, or the attempts to upgrade a card. */
export type RollDetail =
  | {
      readonly odds: PackOdds;
      /** Only in packs with limited cards: how likely, in percent, each card is from one of these themes. */
      readonly limited?: { readonly themes: ReadonlyArray<number>; readonly percent: number };
      readonly promised: Grade | undefined;
      readonly contents: ReadonlyArray<NewCard>;
    }
  | { readonly prismPercent: number; readonly contents: ReadonlyArray<NewCard> }
  | {
      readonly from: NewCard;
      readonly attempts: ReadonlyArray<{
        readonly id: number;
        readonly chance: number;
        readonly price: number;
        readonly isSuccess: boolean;
      }>;
    };
