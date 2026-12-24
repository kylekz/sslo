import { Effect, Schema } from "effect";
import { Comeback, ORIGINAL_COMEBACK, ORIGINAL_WELCOME, WelcomeCalendar } from "./calendars.ts";
import { EventRun } from "./events.ts";
import { KoreanDay } from "./koreanDays.ts";
import { MissionPool } from "./missions.ts";

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

/** Limited themes whose cards are in the featured packs for some days. */
export const ScheduledTheme = Schema.Struct({
  /** Never used again, because the game keeps the pictures of an offer under a number made from this. */
  id: Schema.Int,
  /** The first theme of the release. */
  release: Schema.Int,
  startsOn: KoreanDay,
  /** The first day it is gone again. */
  endsOn: KoreanDay,
});
export type ScheduledTheme = typeof ScheduledTheme.Type;

export const FeaturedPacks = Schema.Struct({
  priceOfTen: between(1, 100_000),
  priceOfOne: between(1, 100_000),
  /** How many single cards of each theme a player can buy a day. */
  singlesPerDay: between(1, 1_000),
  /** The chance, in percent, that a card is from the featured theme. */
  themePercent: between(1, 100),
});
export type FeaturedPacks = typeof FeaturedPacks.Type;

export const SongRewards = Schema.Struct({
  /** Diamonds for a cleared song. */
  diamonds: between(0, 1_000),
  /** How many songs a day pay them. */
  songsPerDay: between(0, 1_000),
  /** Diamonds for the first three stars on a song and difficulty. */
  threeStarBonus: between(0, 1_000),
});
export type SongRewards = typeof SongRewards.Type;

export const PRODUCT_KINDS = ["card_pack", "headphones", "rhythm_points", "special"] as const;

export const ProductKey = Schema.Struct({
  kind: Schema.Literals(PRODUCT_KINDS),
  /** The product's row in the game's own table. */
  code: Schema.Int,
});
export type ProductKey = typeof ProductKey.Type;

export const ProductTerms = Schema.Struct({
  price: between(1, 10_000_000),
  isOnSale: Schema.Boolean,
});
export type ProductTerms = typeof ProductTerms.Type;

/** Without a pool, which the original game did not have. */
const NO_POOL: MissionPool = { daily: 0, weekly: 0 };

/** Everything the admin panel decides about the game. It is saved and published as a whole. */
export const GameContent = Schema.Struct({
  themes: Schema.Array(ScheduledTheme),
  lastThemeId: Schema.Int,
  /** Also the ones that have ended, so that the game does not have to load its texts again without them. */
  events: Schema.Array(EventRun).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  lastEventId: Schema.Int.pipe(Schema.withDecodingDefaultKey(Effect.succeed(0))),
  missionPool: MissionPool.pipe(Schema.withDecodingDefaultKey(Effect.succeed(NO_POOL))),
  featuredPacks: FeaturedPacks,
  songRewards: SongRewards,
  welcome: WelcomeCalendar.pipe(Schema.withDecodingDefaultKey(Effect.succeed(ORIGINAL_WELCOME))),
  comeback: Comeback.pipe(Schema.withDecodingDefaultKey(Effect.succeed(ORIGINAL_COMEBACK))),
  /** Only products that differ from the game's own table. */
  products: Schema.Array(Schema.Struct({ ...ProductKey.fields, ...ProductTerms.fields })),
});
export type GameContent = typeof GameContent.Type;

/** The game as it was, which is also the first draft: no limited themes or events, and songs pay no diamonds. */
export const ORIGINAL_CONTENT: GameContent = {
  themes: [],
  lastThemeId: 0,
  events: [],
  lastEventId: 0,
  missionPool: NO_POOL,
  featuredPacks: { priceOfTen: 150, priceOfOne: 15, singlesPerDay: 10, themePercent: 20 },
  songRewards: { diamonds: 0, songsPerDay: 0, threeStarBonus: 0 },
  welcome: ORIGINAL_WELCOME,
  comeback: ORIGINAL_COMEBACK,
  products: [],
};

const isSameProduct = (one: ProductKey, other: ProductKey) =>
  one.kind === other.kind && one.code === other.code;

/** What a product costs now. `original` is what the game's own table says. */
export const termsOf = (
  content: GameContent,
  key: ProductKey,
  original: ProductTerms,
): ProductTerms => content.products.find((product) => isSameProduct(product, key)) ?? original;

export const withTerms = (
  content: GameContent,
  { kind, code }: ProductKey,
  { price, isOnSale }: ProductTerms,
  original: ProductTerms,
): GameContent => {
  const others = content.products.filter((product) => !isSameProduct(product, { kind, code }));
  const isOriginal = price === original.price && isOnSale === original.isOnSale;
  return {
    ...content,
    products: isOriginal ? others : [...others, { kind, code, price, isOnSale }],
  };
};

export const isOverlapping = (one: ScheduledTheme, other: ScheduledTheme): boolean =>
  one.startsOn < other.endsOn && other.startsOn < one.endsOn;
