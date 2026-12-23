import { GRADE, type Grade } from "./grades.ts";

export type PackKind = "normal" | "premium" | "prism";

type GradeOdds = ReadonlyArray<{ readonly grade: Grade; readonly weight: number }>;

export type PackOdds = {
  readonly grades: GradeOdds;
  /** Each card has this chance, in percent, of being the prism version. */
  readonly prismPercent: number;
};

/** The largest offer in the shop texts is ten times the usual chance, and the best chance they mention is 50%. */
export const PRISM_PERCENT = 5;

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
