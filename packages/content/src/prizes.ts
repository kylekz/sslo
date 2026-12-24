import { Schema } from "effect";
import { GRADE_LETTERS } from "./grades.ts";
import { SELECTORS } from "./selectors.ts";

/** Which cards a prize can hold. Limited cards are only in the pools that name them. */
export const CardPool = Schema.Union([
  /** All regular themes, like the packs in the shop. */
  Schema.Struct({ kind: Schema.Literal("regular") }),
  /** All limited themes, except those whose first days on the schedule are still to come. */
  Schema.Struct({ kind: Schema.Literal("limited") }),
  /** One theme, regular or limited, and only one person's cards unless `artist` is null. */
  Schema.Struct({
    kind: Schema.Literal("theme"),
    theme: Schema.Int,
    artist: Schema.NullOr(Schema.Int),
  }),
  /** The regular themes of one album. */
  Schema.Struct({ kind: Schema.Literal("group"), group: Schema.Int }),
  /** The regular cards of one person, from all albums. */
  Schema.Struct({ kind: Schema.Literal("artist"), artist: Schema.Int }),
]);
export type CardPool = typeof CardPool.Type;

export const PACK_KINDS = ["normal", "premium", "prism"] as const;
export type PackKind = (typeof PACK_KINDS)[number];

/** The game has a picture for packs of these sizes. */
export const PACK_SIZES = [1, 5, 10, 30] as const;
export type PackSize = (typeof PACK_SIZES)[number];

/** How likely a power-up card works, in percent. The game has a card for each. */
export const POWER_UPS = [100, 70, 50, 30, 10] as const;
export type PowerUp = (typeof POWER_UPS)[number];

const quantity = (maximum: number) => Schema.Int.check(Schema.isBetween({ minimum: 1, maximum }));

/** A wallpaper for the lobby, which the game calls a background in most places. */
export const BackgroundPrize = Schema.Struct({
  kind: Schema.Literal("background"),
  code: Schema.Int,
});
/** Several profile pictures that belong together. */
export const ProfileSetPrize = Schema.Struct({
  kind: Schema.Literal("profile_set"),
  code: Schema.Int,
});

/** What the game can show anywhere, and what players can get as often as they like. */
const PLAIN_PRIZES = [
  Schema.Struct({
    kind: Schema.Literal("currency"),
    currency: Schema.Literals(["diamond", "rhythm_point", "headphone"]),
    quantity: quantity(10_000_000),
  }),
  Schema.Struct({ kind: Schema.Literal("theme_changer"), quantity: quantity(100) }),
  Schema.Struct({
    kind: Schema.Literal("single_cards"),
    pool: CardPool,
    /** The place in GRADE_LETTERS. */
    grade: Schema.Literals([0, 1, 2, 3, 4]),
    /** Whether all of them are prism cards. Otherwise each one has the usual small chance. */
    isPrism: Schema.Boolean,
    quantity: quantity(100),
  }),
  Schema.Struct({
    kind: Schema.Literal("pack"),
    pack: Schema.Literals(PACK_KINDS),
    pool: CardPool,
    size: Schema.Literals(PACK_SIZES),
  }),
  Schema.Struct({
    kind: Schema.Literal("power_ups"),
    percent: Schema.Literals(POWER_UPS),
    quantity: quantity(100),
  }),
] as const;
const SIMPLE_PRIZES = [...PLAIN_PRIZES, BackgroundPrize, ProfileSetPrize] as const;

/** A message from which the player picks a card. The number is a key of SELECTORS. */
const CardChoicePrize = Schema.Struct({
  kind: Schema.Literal("card_choice"),
  selector: Schema.Int,
});

/** One of several things that can be in a box. Its chance is its share of all weights. */
export const BoxOption = Schema.Struct({
  weight: Schema.Finite.check(Schema.isGreaterThan(0)),
  prize: Schema.Union(SIMPLE_PRIZES),
});
export type BoxOption = typeof BoxOption.Type;

/** Something a player can get. Cards are drawn and boxes opened when they receive it. */
export const Prize = Schema.Union([
  ...SIMPLE_PRIZES,
  CardChoicePrize,
  Schema.Struct({
    kind: Schema.Literal("box"),
    options: Schema.Array(BoxOption).check(Schema.isMinLength(1)),
  }),
]);
export type Prize = typeof Prize.Type;
export type SingleCards = Extract<Prize, { kind: "single_cards" }>;

/**
 * What an attendance calendar can give. The game only shows rewards with the name of the calendar there, and the diamonds
 * for a wallpaper or a picture that a player has already come under another one.
 */
export const CalendarPrize = Schema.Union([...PLAIN_PRIZES, CardChoicePrize]);
export type CalendarPrize = typeof CalendarPrize.Type;

const CURRENCY_NAMES = {
  diamond: ["diamond", "diamonds"],
  rhythm_point: ["rhythm point", "rhythm points"],
  headphone: ["headphone", "headphones"],
} as const;

const count = (amount: number, [one, many]: readonly [string, string]): string =>
  `${amount.toLocaleString("en")} ${amount === 1 ? one : many}`;

/** Finds the names of things that players collect, by their numbers. */
export type PrizeNames = {
  readonly theme: (code: number) => string;
  readonly group: (code: number) => string;
  readonly artist: (code: number) => string;
  readonly background: (code: number) => string;
  readonly profileSet: (code: number) => string;
};

/** Where the cards of a pool are from, to put after "cards". */
const poolName = (pool: CardPool, names: PrizeNames): string => {
  switch (pool.kind) {
    case "regular":
      return "";
    case "limited":
      return " from limited themes";
    case "theme":
      return pool.artist === null
        ? ` of ${names.theme(pool.theme)}`
        : ` of ${names.artist(pool.artist)} from ${names.theme(pool.theme)}`;
    case "group":
      return ` of ${names.group(pool.group)}`;
    case "artist":
      return ` of ${names.artist(pool.artist)}`;
  }
};

const describeCards = (
  { grade, isPrism, pool }: Pick<SingleCards, "grade" | "isPrism" | "pool">,
  quantity: number,
  names: PrizeNames,
): string => {
  const kind = `${GRADE_LETTERS[grade]}${isPrism ? " prism" : ""}`;
  return `${count(quantity, [`${kind} card`, `${kind} cards`])}${poolName(pool, names)}`;
};

/** Describes a prize in the middle of a sentence, such as "2 A cards of HEAT". */
export const describePrize = (prize: Prize, names: PrizeNames): string => {
  switch (prize.kind) {
    case "currency":
      return count(prize.quantity, CURRENCY_NAMES[prize.currency]);
    case "theme_changer":
      return count(prize.quantity, ["theme exchanger", "theme exchangers"]);
    case "single_cards":
      return describeCards(prize, prize.quantity, names);
    case "pack": {
      const cards = count(prize.size, ["card", "cards"]);
      return `a ${prize.pack} pack with ${cards}${poolName(prize.pool, names)}`;
    }
    case "power_ups":
      return `${count(prize.quantity, ["power-up card", "power-up cards"])} (${prize.percent}%)`;
    case "background":
      return `the wallpaper “${names.background(prize.code)}”`;
    case "profile_set":
      return `the profile pictures “${names.profileSet(prize.code)}”`;
    case "card_choice": {
      const selector = SELECTORS.get(prize.selector);
      return selector === undefined
        ? "a choice between cards"
        : `a choice of ${describeCards(selector, 1, names)}`;
    }
    case "box":
      return "a random box";
  }
};
