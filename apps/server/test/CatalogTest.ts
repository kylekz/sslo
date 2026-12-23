import { Layer } from "effect";
import { Catalog, type Achievement, type Card } from "../src/catalog/Catalog.ts";

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>) => new Map(rows.map((row) => [row.code, row]));

const card = (code: number, artistID: number, theme: number, options: Partial<Card> = {}): Card => ({
  code,
  groupID: 1001,
  artistID,
  theme,
  type: 0,
  percentage: 1,
  intensifyPercentage: 0,
  sellStartAt: null,
  sellEndAt: null,
  ...options,
});

const MEMBERS = Array.from({ length: 11 }, (_, index) => index + 1);
const range = (length: number) => Array.from({ length }, (_, index) => index);

/** Power-up cards that always work and never do. */
export const SURE_POWER_UP = 30001;
export const HOPELESS_POWER_UP = 30005;

export const UPGRADE_PRICE = 100;
const GRADES = ["C", "B", "A", "S", "R"];

/** Every upgrade costs the same. Power-up cards decide whether one works, and other cards always do. */
const upgradeOdds = range(70).map((code) => ({
  code,
  ...Object.fromEntries(
    GRADES.flatMap((grade) =>
      range(grade === "R" ? 50 : 5).flatMap((level) => [
        [`${grade}${level + 1}`, 100],
        [`${grade}${level + 1}Price`, UPGRADE_PRICE],
      ]),
    ),
  ),
}));

/** The real tables come with the game, so tests use a small set with one song, two themes and round numbers. */
export const CatalogTest = Layer.succeed(Catalog, {
  songs: byCode([
    {
      code: 1,
      groupData: 1001,
      easyPatternCount: 100,
      normalPatternCount: 200,
      hardPatternCount: 300,
      twoStarMaxMiss: 5,
      threeStarMaxMiss: 0,
    },
  ]),
  songLengths: byCode([{ code: 1, seconds: 60 }]),
  cards: byCode([
    ...MEMBERS.map((member) => card(1000 + member, member, 1001)),
    ...MEMBERS.map((member) => card(1100 + member, member, 1001, { type: 1 })),
    ...MEMBERS.map((member) => card(1200 + member, member, 1002)),
    card(1301, 1, 1003, { percentage: 0 }),
    card(SURE_POWER_UP, SURE_POWER_UP, SURE_POWER_UP, { percentage: 0, intensifyPercentage: 100 }),
    card(HOPELESS_POWER_UP, HOPELESS_POWER_UP, HOPELESS_POWER_UP, { percentage: 0, intensifyPercentage: 0.0001 }),
  ]),
  cardStats: byCode(range(70).map((code) => ({ code, minEnergy: 10 + code, maxEnergy: 10 + code, minScore: 10 + code, maxScore: 10 + code }))),
  cardPacks: byCode([
    { code: 0, price: 240, quantity: 30, bonusQuantity: 0, paymentCategory: 1 },
    { code: 5, price: 5000, quantity: 5, bonusQuantity: 0, paymentCategory: 0 },
    { code: 900, price: 0, quantity: 1, bonusQuantity: 0, paymentCategory: 0 },
  ]),
  sellPrices: byCode([200, 600, 1200, 1800, 2400].map((price, code) => ({ code, price }))),
  inventoryExpansions: byCode([{ code: 0, currentExpandCount: 0, quantity: 20, price: 5 }]),
  themes: byCode([
    { code: 1001, themePercentage: 20 },
    { code: 1002, themePercentage: 20 },
    { code: 1003, themePercentage: 0 },
  ]),
  achievements: byCode<Achievement>([
    { code: 0, collectionPointType: 0, pointValue: 11, rewardQuantity: 10 },
    { code: 1, collectionPointType: 0, pointValue: 1000, rewardQuantity: 11 },
    { code: 1000, collectionPointType: 1, pointValue: 3, rewardQuantity: 2000 },
  ]),
  upgradeOdds: byCode(upgradeOdds),
});
