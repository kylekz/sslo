import { GRADE_LETTERS } from "@sslo/content/grades";
import type {
  CalendarPrize,
  CardPool,
  PackKind,
  PackSize,
  Prize,
  PrizeNames,
} from "@sslo/content/prizes";
import { SELECTORS } from "@sslo/content/selectors";
import type { EventText } from "@sslo/content/texts";
import { Schema } from "effect";
import { prizeOfEventMission, prizeOfPass } from "../economy/originalPrizes.ts";
import type { Rows } from "./tables.ts";

/** A picture is a row of `erd`. */
type NewLook = { readonly icon: number; readonly name: string };

const OriginalMission = Schema.Struct({
  code: Schema.Int,
  item: Schema.Int,
  rewardQuantity: Schema.Int,
  itemIcon: Schema.Int,
  itemName: Schema.Int,
  /** 0 for the rows that end a page and are not missions. */
  value: Schema.Int.check(Schema.isGreaterThan(0)),
});

const CURRENCIES = {
  diamond: { icon: 226, name: "Diamonds" },
  rhythm_point: { icon: 227, name: "RP" },
  headphone: { icon: 228, name: "Headphones" },
};
/** From C to R. */
const CARDS = [230, 231, 232, 233, 234];
const PRISM_CARDS = [300, 299, 298, 297, 296];
const SELECTOR_CARDS = [295, 294, 293, 292, 291];
const PACKS = {
  normal: { 1: 303, 5: 251, 10: 252, 30: 253 },
  premium: { 1: 302, 5: 248, 10: 249, 30: 250 },
  prism: { 1: 282, 5: 283, 10: 284, 30: 285 },
} satisfies Record<PackKind, Record<PackSize, number>>;
const LIMITED_PACKS = {
  normal: PACKS.normal,
  premium: { 1: 274, 5: 275, 10: 276, 30: 277 },
  prism: { 1: 278, 5: 279, 10: 280, 30: 281 },
} satisfies typeof PACKS;
const PACK_NAMES = { normal: "Card Pack", premium: "Premium Pack", prism: "Prism Pack" };
const POWER_UPS = { 10: 235, 30: 236, 50: 237, 70: 238, 100: 239 };
const THEME_EXCHANGER = 254;
/** A box with a bow, for everything without a picture of its own. The game only has faces of some sets of pictures. */
const PRESENT = 1841;

const quantityOf = (prize: Prize): number => {
  if (prize.kind === "pack") return prize.size;
  return "quantity" in prize ? prize.quantity : 1;
};

const poolKey = (pool: CardPool): string => {
  switch (pool.kind) {
    case "regular":
    case "limited":
      return pool.kind;
    case "group":
      return `group ${pool.group}`;
    case "artist":
      return `artist ${pool.artist}`;
    case "theme":
      return `theme ${pool.theme} ${pool.artist}`;
  }
};

/** Everything about a prize but how many. The game shows the number next to the name. */
const keyOf = (prize: Prize): string => {
  switch (prize.kind) {
    case "currency":
      return prize.currency;
    case "theme_changer":
      return prize.kind;
    case "single_cards":
      return `${prize.grade} ${prize.isPrism} ${poolKey(prize.pool)}`;
    case "pack":
      return `${prize.pack} ${prize.size} ${poolKey(prize.pool)}`;
    case "power_ups":
      return `${prize.kind} ${prize.percent}`;
    case "background":
    case "profile_set":
      return `${prize.kind} ${prize.code}`;
    case "card_choice":
      return `${prize.kind} ${prize.selector}`;
    case "box":
      return JSON.stringify(
        prize.options.map((option) => [
          option.weight,
          keyOf(option.prize),
          quantityOf(option.prize),
        ]),
      );
  }
};

/** Where cards are from, to put in front of their name. */
const poolName = (pool: CardPool, names: PrizeNames): string => {
  switch (pool.kind) {
    case "regular":
      return "";
    case "limited":
      return "Limited Theme ";
    case "group":
      return `${names.group(pool.group)} `;
    case "artist":
      return `${names.artist(pool.artist)} `;
    case "theme":
      return pool.artist === null
        ? `'${names.theme(pool.theme)}' `
        : `'${names.theme(pool.theme)}' ${names.artist(pool.artist)} `;
  }
};

const newLook = (prize: Prize, names: PrizeNames): NewLook => {
  switch (prize.kind) {
    case "currency":
      return CURRENCIES[prize.currency];
    case "theme_changer":
      return { icon: THEME_EXCHANGER, name: "Theme Exchanger" };
    case "single_cards":
      return {
        icon: (prize.isPrism ? PRISM_CARDS : CARDS)[prize.grade] ?? PRESENT,
        name: `${poolName(prize.pool, names)}${prize.isPrism ? "Prism " : ""}${GRADE_LETTERS[prize.grade]} Grade Card`,
      };
    case "pack":
      return {
        icon: (prize.pool.kind === "limited" ? LIMITED_PACKS : PACKS)[prize.pack][prize.size],
        name: `${poolName(prize.pool, names)}${PACK_NAMES[prize.pack]}`,
      };
    case "power_ups":
      return { icon: POWER_UPS[prize.percent], name: `${prize.percent}% Power Up Card` };
    case "background":
      return { icon: PRESENT, name: `'${names.background(prize.code)}' Wallpaper` };
    case "profile_set":
      return { icon: PRESENT, name: `'${names.profileSet(prize.code)}' Profile Pictures` };
    case "card_choice": {
      const grade = SELECTORS.get(prize.selector)?.grade ?? 0;
      return {
        icon: SELECTOR_CARDS[grade] ?? PRESENT,
        name: `${GRADE_LETTERS[grade]} Grade Card of your choice`,
      };
    }
    case "box":
      return { icon: PRESENT, name: "Random Box" };
  }
};

/** What the game would call a reward, without how many. */
export const nameOfReward = (prize: Prize, names: PrizeNames): string => newLook(prize, names).name;

/** Counts things, and finds the one that came up most often. */
const makeTally = <Look>(isSame: (one: Look, other: Look) => boolean) => {
  const seen = new Map<string, ReadonlyArray<{ readonly look: Look; readonly count: number }>>();
  return {
    add: (key: string, look: Look) => {
      const looks = seen.get(key) ?? [];
      const count = (looks.find((other) => isSame(other.look, look))?.count ?? 0) + 1;
      seen.set(key, [...looks.filter((other) => !isSame(other.look, look)), { look, count }]);
    },
    mostCommon: (key: string): Look | undefined =>
      (seen.get(key) ?? []).toSorted((one, other) => other.count - one.count)[0]?.look,
  };
};

/**
 * Finds out how a mission shows its reward. The original missions have a picture for many, such as each wallpaper and
 * the cards of each limited theme. Where they differ for the same reward, the most common one wins.
 */
export const makeRewardLooks = (originals: Rows, names: PrizeNames) => {
  const looks = makeTally<{ readonly icon: number; readonly name: number }>(
    (one, other) => one.icon === other.icon && one.name === other.name,
  );
  for (const mission of originals.filter(Schema.is(OriginalMission)))
    looks.add(keyOf(prizeOfEventMission(mission)), {
      icon: mission.itemIcon,
      name: mission.itemName,
    });
  /** The columns for it. `numberOf` gives a new name its number. */
  return (prize: Prize, numberOf: (text: EventText) => number) => {
    const known = looks.mostCommon(keyOf(prize));
    const { icon, name } = newLook(prize, names);
    return {
      itemIcon: known?.icon ?? icon,
      itemName: known?.name ?? numberOf({ english: name, korean: null }),
      rewardQuantity: quantityOf(prize),
      // The number of the original reward, which the game never reads
      item: 0,
    };
  };
};
export type RewardLooks = ReturnType<typeof makeRewardLooks>;

const FreeReward = Schema.Struct({
  starPassID: Schema.Int,
  freePassItemIcon: Schema.Int,
  freePassRewardQuantity: Schema.Int,
});
const PremiumReward = Schema.Struct({
  starPassID: Schema.Int,
  premiumPassItemIcon: Schema.Int,
  premiumPassQuantity: Schema.Int,
});

/** The pictures in star passes are larger than those of missions, so they are other rows of `erd`. */
const LARGE = {
  currencies: { diamond: 202, rhythm_point: 201, headphone: 272 },
  cards: [203, 204, 205, 206, 207],
  prismCards: [1514, 1513, 1512, 1511, 1510],
  selectorCards: [1309, 1308, 1307, 1306, 1305],
  packs: {
    normal: { 1: 208, 5: 209, 10: 210, 30: 211 },
    premium: { 1: 212, 5: 213, 10: 214, 30: 215 },
    prism: { 1: 217, 5: 218, 10: 219, 30: 220 },
  } satisfies Record<PackKind, Record<PackSize, number>>,
  powerUps: { 10: 1315, 30: 1316, 50: 1317, 70: 1318, 100: 1319 },
  present: 221,
};

const largeIcon = (prize: Prize): number => {
  switch (prize.kind) {
    case "currency":
      return LARGE.currencies[prize.currency];
    case "single_cards":
      return (prize.isPrism ? LARGE.prismCards : LARGE.cards)[prize.grade] ?? LARGE.present;
    case "pack":
      return LARGE.packs[prize.pack][prize.size];
    case "power_ups":
      return LARGE.powerUps[prize.percent];
    case "card_choice":
      return LARGE.selectorCards[SELECTORS.get(prize.selector)?.grade ?? 0] ?? LARGE.present;
    default:
      return LARGE.present;
  }
};

/**
 * Finds out how a star pass shows a reward, which is only a picture and a number. It uses the pictures of the original
 * passes for what they gave.
 */
export const makePassLooks = (free: Rows, premium: Rows) => {
  const icons = makeTally<number>((one, other) => one === other);
  const add = (pass: number, icon: number, quantity: number) =>
    icons.add(keyOf(prizeOfPass(pass, icon, quantity)), icon);
  for (const row of free.filter(Schema.is(FreeReward)))
    add(row.starPassID, row.freePassItemIcon, row.freePassRewardQuantity);
  for (const row of premium.filter(Schema.is(PremiumReward)))
    add(row.starPassID, row.premiumPassItemIcon, row.premiumPassQuantity);
  return (prize: Prize) => ({
    icon: icons.mostCommon(keyOf(prize)) ?? largeIcon(prize),
    quantity: quantityOf(prize),
  });
};
export type PassLooks = ReturnType<typeof makePassLooks>;

/** It fills the whole place in a calendar, unlike the others from 1500 on. */
const LIMITED_PRISM_R = 1688;

/**
 * The pictures of attendance calendars are as large, but most have room for a number below. The others are packs with
 * the number in the picture. The original calendars had both.
 */
const IN_CALENDAR = {
  currencies: { diamond: 1500, rhythm_point: 1501, headphone: 1502 },
  /** From C to R. */
  cards: [1509, 1508, 1507, 1506, 1505],
  prismCards: [1514, 1513, 1512, 1511, 1510],
  /** The game has none for C cards. */
  limitedCards: [1509, 1522, 1322, 1324, 1505],
  limitedPrismCards: [1514, 1321, 1323, 1724, LIMITED_PRISM_R],
  packs: {
    normal: { 1: 208, 5: 209, 10: 1515, 30: 211 },
    premium: { 1: 212, 5: 1516, 10: 214, 30: 1521 },
    prism: { 1: 1517, 5: 1518, 10: 219, 30: 220 },
  } satisfies Record<PackKind, Record<PackSize, number>>,
  powerUps: { 10: 1315, 30: 1316, 50: 1519, 70: 1520, 100: 1319 },
};
/** Those before fill the whole place, or have the number in them. */
const FIRST_WITH_ROOM = 1500;

/** A present. A calendar never shows a number with it, but the list of what a day gives does. */
export const PRESENT_IN_CALENDAR = 1504;

const calendarIcon = (prize: CalendarPrize): number => {
  switch (prize.kind) {
    case "currency":
      return IN_CALENDAR.currencies[prize.currency];
    case "single_cards": {
      const isLimited = prize.pool.kind === "limited";
      const { cards, prismCards, limitedCards, limitedPrismCards } = IN_CALENDAR;
      const pictures = prize.isPrism
        ? isLimited
          ? limitedPrismCards
          : prismCards
        : isLimited
          ? limitedCards
          : cards;
      return pictures[prize.grade] ?? PRESENT_IN_CALENDAR;
    }
    case "pack":
      return IN_CALENDAR.packs[prize.pack][prize.size];
    case "power_ups":
      return IN_CALENDAR.powerUps[prize.percent];
    case "card_choice":
      return LARGE.selectorCards[SELECTORS.get(prize.selector)?.grade ?? 0] ?? PRESENT_IN_CALENDAR;
    // Its own picture only has the size for missions, and would be tiny here
    case "theme_changer":
      return PRESENT_IN_CALENDAR;
  }
};

/** How a calendar shows a gift. */
export const calendarLook = (prize: CalendarPrize) => {
  const icon = calendarIcon(prize);
  const quantity = quantityOf(prize);
  const hasRoom =
    icon >= FIRST_WITH_ROOM && icon !== LIMITED_PRISM_R && icon !== PRESENT_IN_CALENDAR;
  return {
    icon,
    quantity,
    // It would cover a picture without room for it, so there it only shows if it says something. Packs have it in them
    isNumberShown: hasRoom || (prize.kind !== "pack" && quantity > 1),
  };
};
