import { startOfDay } from "@sslo/content/koreanDays";
import { Layer } from "effect";
import { type Achievement, type Card, Catalog } from "../src/catalog/Catalog.ts";

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>) =>
  new Map(rows.map((row) => [row.code, row]));

const card = (
  code: number,
  artistID: number,
  theme: number,
  options: Partial<Card> = {},
): Card => ({
  code,
  groupID: 1001,
  artistID,
  theme,
  type: 0,
  percentage: 1,
  intensifyPercentage: 0,
  ...options,
});

const MEMBERS = Array.from({ length: 11 }, (_, index) => index + 1);
const range = (length: number) => Array.from({ length }, (_, index) => index);

/** Power-up cards that always work, work every other time and never do. */
export const SURE_POWER_UP = 30001;
export const EVEN_POWER_UP = 30003;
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

const lastMoment = (nextDay: string): number => startOfDay(nextDay) - 1;

const monthlyReward = (
  code: number,
  from: string,
  to: string,
  [clearMusicMin, clearMusicMax]: readonly [number, number],
  diamonds: number,
) => ({
  code,
  startAt: startOfDay(from),
  endAt: lastMoment(to),
  clearMusicMin,
  clearMusicMax,
  icon1: 210,
  quantity1: 10,
  icon2: 202,
  quantity2: diamonds,
  icon3: 201,
  quantity3: 2000,
});

/** Its number is not its code, as in the game. */
const season = (seasonCode: number, from: string, to: string) => ({
  code: seasonCode + 10,
  seasonCode,
  startAt: startOfDay(from),
  endAt: lastMoment(to),
  quantity1: 30,
  rewardAchieveCount: 2,
});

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
    // The two themes of one release that really exists
    card(7201, 1, 7002, { percentage: 0 }),
    card(7202, 1, 7002, { percentage: 0, type: 1 }),
    card(7301, 1, 7003, { percentage: 0 }),
    card(7302, 1, 7003, { percentage: 0, type: 1 }),
    card(SURE_POWER_UP, SURE_POWER_UP, SURE_POWER_UP, { percentage: 0, intensifyPercentage: 100 }),
    card(EVEN_POWER_UP, EVEN_POWER_UP, EVEN_POWER_UP, { percentage: 0, intensifyPercentage: 50 }),
    card(HOPELESS_POWER_UP, HOPELESS_POWER_UP, HOPELESS_POWER_UP, {
      percentage: 0,
      intensifyPercentage: 0.0001,
    }),
  ]),
  cardStats: byCode(
    range(70).map((code) => ({
      code,
      minEnergy: 10 + code,
      maxEnergy: 10 + code,
      minScore: 10 + code,
      maxScore: 10 + code,
    })),
  ),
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
  // The clock of a test starts on the first of January 1970
  attendance: byCode(
    range(31).map((index) => ({
      code: index,
      year: 1970,
      month: 1,
      day: index + 1,
      rewards: [{ icon: 202, quantity: 10 }],
    })),
  ),
  attendanceBonuses: byCode([
    { code: 1, year: 1970, months: 1, consecutive: 3, icon: 201, quantity: 5000 },
  ]),
  playTime: byCode([
    { code: 1, minutes: 5, icon: 1509, quantity: 1 },
    { code: 2, minutes: 10, icon: 1501, quantity: 1000 },
  ]),
  leagueClasses: byCode([
    { code: 0, promote: 5, degrade: 0, rate: 1 },
    { code: 1, promote: 5, degrade: 5, rate: 1.1 },
    { code: 2, promote: 0, degrade: 5, rate: 1.2 },
  ]),
  leagueRewards: byCode([
    { code: 1, leagueClass: 0, grade: 0, itemType: 2, quantity: 10 },
    { code: 2, leagueClass: 0, grade: 1, itemType: 2, quantity: 8 },
    { code: 3, leagueClass: 1, grade: 0, itemType: 2, quantity: 12 },
  ]),
  // Both begin after the time that most tests take place in, so that those have no season
  monthlyRewards: byCode([
    monthlyReward(1, "1971-04-01", "1971-05-01", [1, 1], 20),
    monthlyReward(2, "1971-04-01", "1971-05-01", [2, 9999], 40),
    monthlyReward(3, "1971-05-01", "1971-06-01", [1, 9999], 20),
  ]),
  seasons: byCode([season(1, "1971-04-01", "1971-07-01"), season(2, "1971-07-01", "1971-10-01")]),
  headphoneProducts: byCode([{ code: 3, price: 30, quantity: 60, bonusQuantity: 10 }]),
  rhythmPointProducts: byCode([{ code: 0, price: 10, quantity: 5000, bonusQuantity: 0 }]),
  specialProducts: byCode([
    { code: 0, itemCategory: 14, price1: 200, quantity: 1, bonusQuantity: 0 },
    { code: 1, itemCategory: 15, price1: 10, quantity: 1, bonusQuantity: 0 },
  ]),
  profilePictures: byCode([
    { code: 1001, eventType: 0 },
    { code: 1012, eventType: 25005 },
    { code: 1013, eventType: 25005 },
  ]),
  nicknameCharacters: byCode([
    { code: 1, min: "0x0020", max: "0x007E" },
    { code: 102, min: "0xAC00", max: "0xD7AF" },
  ]),
  blockedWords: byCode([{ code: 1, keyword: "admin" }]),
});
