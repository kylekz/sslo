import { join } from "node:path";
import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { AppConfig } from "../AppConfig.ts";

const Song = Schema.Struct({
  code: Schema.Int,
  /** Which group's cards play this song. */
  groupData: Schema.Int,
  easyPatternCount: Schema.Int,
  normalPatternCount: Schema.Int,
  hardPatternCount: Schema.Int,
  /** The highest share of missed notes, in percent, that still earns this many stars. */
  twoStarMaxMiss: Schema.Finite,
  threeStarMaxMiss: Schema.Finite,
});
export type Song = typeof Song.Type;

const SongLength = Schema.Struct({ code: Schema.Int, seconds: Schema.Finite });

const Card = Schema.Struct({
  code: Schema.Int,
  groupID: Schema.Int,
  artistID: Schema.Int,
  theme: Schema.Int,
  /** 1 for prism cards. */
  type: Schema.Int,
  /** How likely packs pick this card compared to others. Zero for limited themes and power-up cards. */
  percentage: Schema.Finite,
  /** The chance a power-up card gives when used as material. Zero for every other card. */
  intensifyPercentage: Schema.Finite,
  sellStartAt: Schema.NullOr(Schema.Finite),
  sellEndAt: Schema.NullOr(Schema.Finite),
});
export type Card = typeof Card.Type;

/** The range a new card's stats are rolled in, for each grade and level. */
const CardStats = Schema.Struct({
  code: Schema.Int,
  minEnergy: Schema.Int,
  maxEnergy: Schema.Int,
  minScore: Schema.Int,
  maxScore: Schema.Int,
});
export type CardStats = typeof CardStats.Type;

/** Card packs, bought with rhythm points or diamonds. */
const CardPack = Schema.Struct({
  code: Schema.Int,
  price: Schema.Int,
  quantity: Schema.Int,
  bonusQuantity: Schema.Int,
  /** What the client calls the pack in a reward. 0 is a normal pack and 1 a premium one. */
  paymentCategory: Schema.Int,
});
export type CardPack = typeof CardPack.Type;

/** What a card sells for. The code is the grade. */
const SellPrice = Schema.Struct({ code: Schema.Int, price: Schema.Int });

/** More room for cards. Each row is for a player who already bought this many slots. */
const InventoryExpansion = Schema.Struct({
  code: Schema.Int,
  currentExpandCount: Schema.Int,
  quantity: Schema.Int,
  price: Schema.Int,
});

const Theme = Schema.Struct({ code: Schema.Int, themePercentage: Schema.NullOr(Schema.Int) });

/** A reward for filling the card book. */
const Achievement = Schema.Struct({
  code: Schema.Int,
  collectionPointType: Schema.Literals([0, 1]),
  pointValue: Schema.Int,
  rewardQuantity: Schema.Int,
});
export type Achievement = typeof Achievement.Type;

/**
 * Chances and prices for upgrading. The row is the card being upgraded and the column the card used up, both by
 * grade and level, such as C5 for the chance and C5Price for the price.
 */
const UpgradeOdds = Schema.StructWithRest(Schema.Struct({ code: Schema.Int }), [
  Schema.Record(Schema.String, Schema.Finite),
]);

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>): ReadonlyMap<number, A> =>
  new Map(rows.map((row) => [row.code, row]));

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;

  /** Tables are checked while starting, so a broken one stops the server instead of a player's game. */
  const table = <A extends { readonly code: number }, I>(name: string, row: Schema.Codec<A, I>) =>
    files.readFileString(join(contentRoot, "work/catalog", `${name}.json`)).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(row)))),
      Effect.map(byCode),
      Effect.withSpan("Catalog.load", { attributes: { table: name } }),
    );

  return yield* Effect.all(
    {
      songs: table("msd", Song),
      songLengths: table("song_lengths", SongLength),
      cards: table("cdd", Card),
      cardStats: table("cbd", CardStats),
      cardPacks: table("cds", CardPack),
      sellPrices: table("csd", SellPrice),
      inventoryExpansions: table("ces", InventoryExpansion),
      themes: table("tmd", Theme),
      achievements: table("cac", Achievement),
      upgradeOdds: table("cid", UpgradeOdds),
    },
    { concurrency: "unbounded" },
  );
});

/** The game's own rules and prices, from the same tables the client downloads. */
export class Catalog extends Context.Service<Catalog, Effect.Success<typeof make>>()("@sslo/server/catalog/Catalog") {
  static readonly layer = Layer.effect(Catalog, make);
}
