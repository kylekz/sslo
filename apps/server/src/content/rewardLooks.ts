import { GRADE_LETTERS } from "@sslo/content/grades";
import type { CardPool, PackKind, PackSize, Prize, PrizeNames } from "@sslo/content/prizes";
import { SELECTORS } from "@sslo/content/selectors";
import type { EventText } from "@sslo/content/texts";
import { Schema } from "effect";
import { prizeOfEventMission } from "../economy/originalPrizes.ts";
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
const PROFILE = 1719;
/** A box with a bow, for everything without a picture of its own. */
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
      return { icon: PRESENT, name: "Wallpaper" };
    case "profile_set":
      return { icon: PROFILE, name: "Profile Pictures" };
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

type OriginalLook = { readonly count: number; readonly icon: number; readonly name: number };

/**
 * Finds out how a mission shows its reward. The original missions have a picture for many, such as each wallpaper and
 * the cards of each limited theme. Where they differ for the same reward, the most common one wins.
 */
export const makeRewardLooks = (originals: Rows, names: PrizeNames) => {
  const looks = new Map<string, ReadonlyArray<OriginalLook>>();
  for (const mission of originals.filter(Schema.is(OriginalMission))) {
    const key = keyOf(prizeOfEventMission(mission));
    const { itemIcon: icon, itemName: name } = mission;
    const seen = looks.get(key) ?? [];
    const isSame = (look: OriginalLook) => look.icon === icon && look.name === name;
    const count = (seen.find(isSame)?.count ?? 0) + 1;
    looks.set(key, [...seen.filter((look) => !isSame(look)), { count, icon, name }]);
  }
  /** The columns for it. `numberOf` gives a new name its number. */
  return (prize: Prize, numberOf: (text: EventText) => number) => {
    const [known] = (looks.get(keyOf(prize)) ?? []).toSorted(
      (one, other) => other.count - one.count,
    );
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
