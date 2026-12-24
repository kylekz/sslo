import type { BoxOption, PackKind, PowerUp } from "@sslo/content/prizes";
import type { Grade, GradeOdds, PackOdds } from "@sslo/database/types";
import { GRADE } from "./grades.ts";

/** The largest offer in the shop texts is ten times the usual chance, and the best chance they mention is 50%. */
export const PRISM_PERCENT = 5;

/** The shop texts promise twice the usual chance in limited packs of ten. */
export const limitedPrismPercent = (size: number): number =>
  size >= 10 ? PRISM_PERCENT * 2 : PRISM_PERCENT;

const NORMAL_GRADES: GradeOdds = [
  { grade: GRADE.C, weight: 75 },
  { grade: GRADE.B, weight: 20 },
  { grade: GRADE.A, weight: 4.5 },
  { grade: GRADE.S, weight: 0.5 },
];

const PREMIUM_GRADES: GradeOdds = [
  { grade: GRADE.B, weight: 75 },
  { grade: GRADE.A, weight: 20 },
  { grade: GRADE.S, weight: 4.5 },
  { grade: GRADE.R, weight: 0.5 },
];

/**
 * The original odds were only ever shown on a web page we do not have. These follow the 75 / 20 / 5 split the game
 * publishes for its starter packs, with the last 5% shared between the two best grades.
 */
export const PACK_ODDS = {
  normal: {
    grades: NORMAL_GRADES,
    prismPercent: PRISM_PERCENT,
  },
  premium: { grades: PREMIUM_GRADES, prismPercent: PRISM_PERCENT },
  prism: { grades: PREMIUM_GRADES, prismPercent: 100 },
} satisfies Record<PackKind, PackOdds>;

/** The shop promises one card of at least this grade in premium packs, by the number of cards. */
export const guaranteedGrade = (kind: PackKind, size: number): Grade | undefined => {
  if (kind !== "premium") return undefined;
  if (size >= 30) return GRADE.R;
  if (size >= 10) return GRADE.S;
  return size >= 5 ? GRADE.A : undefined;
};

const rhythmPoints = (quantity: number, weight: number): BoxOption => ({
  weight,
  prize: { kind: "currency", currency: "rhythm_point", quantity },
});
const singleCards = (grade: Grade, quantity: number, weight: number): BoxOption => ({
  weight,
  prize: { kind: "single_cards", pool: { kind: "regular" }, grade, isPrism: false, quantity },
});
const pack = (kind: PackKind, size: 5 | 10, weight: number): BoxOption => ({
  weight,
  prize: { kind: "pack", pack: kind, pool: { kind: "regular" }, size },
});
const powerUps = (percent: PowerUp, quantity: number, weight: number): BoxOption => ({
  weight,
  prize: { kind: "power_ups", percent, quantity },
});

/**
 * Boxes from the events for the first anniversary. The game's help says what is in them, but not how likely each thing
 * is, so these odds are ours. The better something is, the rarer it is.
 */
export const CONCERT_BOXES = {
  ticket: [
    rhythmPoints(2_500, 40),
    rhythmPoints(5_000, 30),
    rhythmPoints(7_500, 20),
    rhythmPoints(10_000, 10),
  ],
  goods: [
    singleCards(GRADE.A, 2, 40),
    singleCards(GRADE.S, 1, 25),
    pack("premium", 5, 25),
    pack("premium", 10, 10),
  ],
  lightStick: [
    ...[1, 2, 3, 4].map((quantity) => powerUps(30, quantity, 12.5)),
    ...[1, 2, 3].map((quantity) => powerUps(50, quantity, 10)),
    ...[1, 2].map((quantity) => powerUps(70, quantity, 7.5)),
    powerUps(100, 1, 5),
  ],
  gift: [pack("normal", 5, 70), pack("normal", 10, 30)],
  cd: [pack("premium", 5, 70), pack("premium", 10, 30)],
} satisfies Record<string, ReadonlyArray<BoxOption>>;
