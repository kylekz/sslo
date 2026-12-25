import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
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

/** Card packs, bought with rhythm points or diamonds. */
const CardPack = Schema.Struct({
  code: Schema.Int,
  price: Schema.Int,
  quantity: Schema.Int,
  bonusQuantity: Schema.Int,
  /** What the client calls the pack in a reward. 0 is a normal pack and 1 a premium one. */
  paymentCategory: Schema.Int,
});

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

/** The rewards for each calendar day, named by the picture the client shows. */
const AttendanceDay = Schema.Struct({
  code: Schema.Int,
  year: Schema.Int,
  month: Schema.Int,
  day: Schema.Int,
  rewards: Schema.Array(Schema.Struct({ icon: Schema.Int, quantity: Schema.Int })),
});

/** An extra reward for attending this many days in a row within a month. */
const AttendanceBonus = Schema.Struct({
  code: Schema.Int,
  year: Schema.Int,
  months: Schema.Int,
  consecutive: Schema.Int,
  icon: Schema.Int,
  quantity: Schema.Int,
});

const PlayTimeReward = Schema.Struct({
  code: Schema.Int,
  minutes: Schema.Int,
  icon: Schema.Int,
  quantity: Schema.Int,
});

/** One class of the weekly league. */
const LeagueClass = Schema.Struct({
  code: Schema.Int,
  /** How many of the best players move up, and how many of the last ones move down. */
  promote: Schema.Int,
  degrade: Schema.Int,
  /** Songs pay this many times the normal rhythm points. */
  rate: Schema.Finite,
});

const LeagueReward = Schema.Struct({
  code: Schema.Int,
  leagueClass: Schema.Int,
  /** The place in the league, counted from 0. */
  grade: Schema.Int,
  itemType: Schema.Int,
  quantity: Schema.Int,
});

/** What a month pays for songs with a high score. Each row is for some numbers of songs, and names three pictures. */
const MonthlyReward = Schema.Struct({
  code: Schema.Int,
  /** In milliseconds. Both ends belong to the month. */
  startAt: Schema.Int,
  endAt: Schema.Int,
  clearMusicMin: Schema.Int,
  clearMusicMax: Schema.Int,
  icon1: Schema.Int,
  quantity1: Schema.Int,
  icon2: Schema.Int,
  quantity2: Schema.Int,
  icon3: Schema.Int,
  quantity3: Schema.Int,
});

/** A season of world records, and the diamonds that each song pays after it. */
const Season = Schema.Struct({
  code: Schema.Int,
  seasonCode: Schema.Int,
  startAt: Schema.Int,
  endAt: Schema.Int,
  quantity1: Schema.Int,
  /** For how many songs a player can get them at most. */
  rewardAchieveCount: Schema.Int,
});

/** Headphones and rhythm points, which are sold for diamonds. */
const CurrencyProduct = Schema.Struct({
  code: Schema.Int,
  price: Schema.Int,
  quantity: Schema.Int,
  bonusQuantity: Schema.Int,
});
export type CurrencyProduct = typeof CurrencyProduct.Type;

const SpecialProduct = Schema.Struct({
  code: Schema.Int,
  itemCategory: Schema.Int,
  price1: Schema.Int,
  quantity: Schema.Int,
  bonusQuantity: Schema.Int,
});

/** Pictures with an event type belong to a set, which players have to get first. */
const ProfilePicture = Schema.Struct({ code: Schema.Int, eventType: Schema.Int });

/** A range of characters that nicknames may use, as hexadecimal numbers. */
const NicknameCharacters = Schema.Struct({
  code: Schema.Int,
  min: Schema.String,
  max: Schema.String,
});

const BlockedWord = Schema.Struct({ code: Schema.Int, keyword: Schema.String });

/**
 * Chances and prices for upgrading. The row is the card being upgraded and the column the card used up, both by
 * grade and level, such as C5 for the chance and C5Price for the price.
 */
const UpgradeOdds = Schema.StructWithRest(Schema.Struct({ code: Schema.Int }), [
  Schema.Record(Schema.String, Schema.Finite),
]);

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>): Map<number, A> =>
  new Map(rows.map((row) => [row.code, row]));

/** Reads one of the game's tables, as the toolkit's assets command writes them. */
export const readTable = Effect.fnUntraced(function* <A, I>(name: string, row: Schema.Codec<A, I>) {
  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;
  const text = yield* files.readFileString(join(contentRoot, "work/catalog", `${name}.json`));
  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(row)))(text);
});

/** Tables are checked while starting, so a broken one stops the server instead of a player's game. */
const table = <A extends { readonly code: number }, I>(name: string, row: Schema.Codec<A, I>) =>
  readTable(name, row).pipe(
    Effect.map(byCode),
    Effect.withSpan("Catalog.load", { attributes: { table: name } }),
  );

const make = Effect.all(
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
    attendance: table("attendance", AttendanceDay),
    attendanceBonuses: table("acd", AttendanceBonus),
    playTime: table("play_time", PlayTimeReward),
    leagueClasses: table("lwi", LeagueClass),
    leagueRewards: table("lwr", LeagueReward),
    monthlyRewards: table("mrc", MonthlyReward),
    seasons: table("wrc", Season),
    headphoneProducts: table("hps", CurrencyProduct),
    rhythmPointProducts: table("rps", CurrencyProduct),
    specialProducts: table("dcs", SpecialProduct),
    profilePictures: table("prd", ProfilePicture),
    nicknameCharacters: table("icd", NicknameCharacters),
    blockedWords: table("wfd", BlockedWord),
  },
  { concurrency: "unbounded" },
);

/**
 * The game's own rules and prices, from the same tables the client downloads. Nothing in here changes while the server
 * runs, except for cards, themes and songs, which LiveContent takes from the newest publication.
 */
export class Catalog extends Context.Service<Catalog, Effect.Success<typeof make>>()(
  "@sslo/server/catalog/Catalog",
) {
  static readonly layer = Layer.effect(Catalog, make);
}
