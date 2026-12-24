import type { CardPool } from "./prizes.ts";

/** Which cards a player can pick from, and the numbers of the game's own texts for it. */
export type Selector = {
  readonly pool: CardPool;
  /** The place in GRADE_LETTERS. */
  readonly grade: 0 | 1 | 2 | 3 | 4;
  /** Whether only prism cards can be picked. */
  readonly isPrism: boolean;
  readonly name: number;
  readonly description: number;
};

const B = 1;
const A = 2;
const S = 3;
const R = 4;

const limited = (
  grade: Selector["grade"],
  name: number,
  description: number,
  isPrism = true,
): Selector => ({ pool: { kind: "limited" }, grade, isPrism, name, description });

/**
 * The choices between cards of the original game, by their row in its table. The game takes the picture from there, and
 * whether it shows prism cards only. The rest is just in the names.
 */
export const SELECTORS: ReadonlyMap<number, Selector> = new Map([
  // The last reward of star passes
  [2034, limited(A, 181_710_004, 181_720_004)],
  [30_030, limited(A, 181_710_004, 181_720_005)],
  [30_047, limited(A, 181_710_004, 181_720_008)],
  [30_048, limited(A, 181_710_004, 181_720_008)],
  [30_052, limited(A, 181_710_004, 181_720_011)],
  [30_053, limited(R, 181_710_005, 181_720_012)],
  [30_058, limited(A, 181_710_004, 181_720_013)],
  // For any occasion
  [30_060, limited(B, 181_710_006, 181_720_014)],
  [30_049, limited(A, 181_710_004, 181_720_009)],
  [30_062, limited(S, 181_710_007, 181_720_014)],
  [30_055, limited(R, 181_710_005, 181_720_009)],
  [30_072, limited(R, 181_710_008, 181_720_016, false)],
]);

/** The ones whose texts name no occasion, so they fit any gift. */
export const GIFT_SELECTORS = [30_060, 30_049, 30_062, 30_055, 30_072] as const;
