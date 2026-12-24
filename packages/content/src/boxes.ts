import { type GameCatalog, themesIn } from "./catalog.ts";
import type { NormalBox, PremiumBox } from "./events.ts";
import { type BoxOption, describePrize, type Prize, type PrizeNames } from "./prizes.ts";

type BoxPrize = BoxOption["prize"];
type SingleCards = Extract<BoxPrize, { kind: "single_cards" }>;
type Pack = Extract<BoxPrize, { kind: "pack" }>;

/** The game names a range for some things. Each of these amounts gets the same share of the weight. */
const oneOf = (
  weight: number,
  amounts: ReadonlyArray<number>,
  prizeOf: (quantity: number) => BoxPrize,
): ReadonlyArray<BoxOption> =>
  amounts.map((quantity) => ({ weight: weight / amounts.length, prize: prizeOf(quantity) }));

const diamonds = (quantity: number): BoxPrize => ({
  kind: "currency",
  currency: "diamond",
  quantity,
});
const rhythmPoints = (quantity: number): BoxPrize => ({
  kind: "currency",
  currency: "rhythm_point",
  quantity,
});
const powerUps =
  (percent: 100 | 50) =>
  (quantity: number): BoxPrize => ({ kind: "power_ups", percent, quantity });
const cards =
  (grade: SingleCards["grade"]) =>
  (quantity: number): BoxPrize => ({
    kind: "single_cards",
    pool: { kind: "regular" },
    grade,
    isPrism: false,
    quantity,
  });
const limitedPrismCards =
  (grade: SingleCards["grade"]) =>
  (quantity: number): BoxPrize => ({
    kind: "single_cards",
    pool: { kind: "limited" },
    grade,
    isPrism: true,
    quantity,
  });
const pack = (weight: number, kind: "normal" | "premium", size: Pack["size"]): BoxOption => ({
  weight,
  prize: { kind: "pack", pack: kind, pool: { kind: "regular" }, size },
});
const limitedPrismPack = (weight: number, size: Pack["size"]): BoxOption => ({
  weight,
  prize: { kind: "pack", pack: "prism", pool: { kind: "limited" }, size },
});

/** What all collecting events of the original game had. The weights are the percentages in its texts. */
export const ORIGINAL_BOXES = {
  normal: {
    price: 70,
    contents: [
      ...oneOf(2, [50, 60, 75, 90, 100], diamonds),
      ...oneOf(39, [50_000, 100_000, 150_000, 200_000], rhythmPoints),
      pack(18, "normal", 10),
      pack(17, "normal", 30),
      ...oneOf(9, [5], cards(2)),
      ...oneOf(6, [3, 4], cards(3)),
      ...oneOf(4, [2, 3], cards(4)),
      limitedPrismPack(3, 1),
      limitedPrismPack(2, 5),
    ],
  },
  premium: {
    price: 300,
    diamonds: 50,
    hours: 8,
    perDay: 5,
    contents: [
      ...oneOf(2, [100, 150, 200, 250, 300], diamonds),
      ...oneOf(4, [100_000, 200_000, 300_000, 400_000, 500_000], rhythmPoints),
      ...oneOf(8, [2, 3], powerUps(50)),
      ...oneOf(5, [1, 2], powerUps(100)),
      pack(30, "premium", 5),
      pack(23, "premium", 10),
      pack(14, "premium", 30),
      ...oneOf(6, [3, 4], limitedPrismCards(2)),
      ...oneOf(5, [2, 3], limitedPrismCards(3)),
      ...oneOf(2.5, [1, 2], limitedPrismCards(4)),
      limitedPrismPack(0.5, 10),
    ],
  },
} as const satisfies { normal: NormalBox; premium: PremiumBox };

/** The names of what boxes can hold. Wallpapers and pictures only have a number here, and no box has them. */
export const boxNames = (catalog: GameCatalog): PrizeNames => {
  const nameIn =
    (options: ReadonlyArray<{ readonly code: number; readonly name: string }>) => (code: number) =>
      options.find((option) => option.code === code)?.name ?? `${code}`;
  return {
    theme: nameIn(themesIn(catalog)),
    group: nameIn(catalog.groups),
    artist: nameIn(catalog.artists),
    background: String,
    profileSet: String,
  };
};

export const totalWeight = (options: ReadonlyArray<Pick<BoxOption, "weight">>): number =>
  options.reduce((sum, { weight }) => sum + weight, 0);

/** Without the last digits that come from adding up fractions. */
export const percentOf = (weight: number, total: number): number =>
  Number(((weight / total) * 100).toFixed(3));

const amountOf = (prize: Prize): number | undefined =>
  "quantity" in prize ? prize.quantity : undefined;

const isSameButAmount = (one: BoxOption, other: BoxOption): boolean => {
  const withoutAmount = ({ weight, prize }: BoxOption) =>
    JSON.stringify({ weight, prize: { ...prize, quantity: null } });
  return amountOf(one.prize) !== undefined && withoutAmount(one) === withoutAmount(other);
};

/**
 * What is in a box and how likely it is, in percent. Equally likely amounts of the same thing that follow each other
 * become one range, such as "3 to 4 S cards".
 */
export const describeBox = (
  options: ReadonlyArray<BoxOption>,
  names: PrizeNames,
): ReadonlyArray<{ readonly text: string; readonly percent: number }> => {
  const ranges: Array<[BoxOption, ...Array<BoxOption>]> = [];
  for (const option of options) {
    const range = ranges.at(-1);
    if (range !== undefined && isSameButAmount(range[0], option)) range.push(option);
    else ranges.push([option]);
  }
  const total = totalWeight(options);
  return ranges.map((range) => {
    const amounts = range.map(({ prize }) => amountOf(prize) ?? 1);
    const smallest = Math.min(...amounts);
    const largest = range[amounts.indexOf(Math.max(...amounts))] ?? range[0];
    const text = describePrize(largest.prize, names);
    return {
      // The amount is the first word of everything that has one
      text: range.length === 1 ? text : `${smallest.toLocaleString("en")} to ${text}`,
      percent: percentOf(totalWeight(range), total),
    };
  });
};
