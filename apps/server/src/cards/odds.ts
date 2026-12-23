import { GRADE, type Grade } from "./grades.ts";

/**
 * The original odds were only ever shown on a web page we do not have. These follow the 75 / 20 / 5 split the game
 * publishes for its starter packs, with the last 5% shared between the two best grades.
 */
type GradeOdds = ReadonlyArray<{ readonly grade: Grade; readonly weight: number }>;

export type PackOdds = {
  readonly grades: GradeOdds;
  /** Each card has this chance, in percent, of being the prism version. */
  readonly prismPercent: number;
};

const NORMAL: PackOdds = {
  grades: [
    { grade: GRADE.C, weight: 750 },
    { grade: GRADE.B, weight: 200 },
    { grade: GRADE.A, weight: 45 },
    { grade: GRADE.S, weight: 5 },
  ],
  prismPercent: 5,
};

const PREMIUM: PackOdds = {
  grades: [
    { grade: GRADE.B, weight: 750 },
    { grade: GRADE.A, weight: 200 },
    { grade: GRADE.S, weight: 45 },
    { grade: GRADE.R, weight: 5 },
  ],
  prismPercent: 5,
};

/** By the category the client gives the pack. Prism and event packs are not on sale. */
export const PACK_ODDS: ReadonlyMap<number, PackOdds> = new Map([
  [0, NORMAL],
  [1, PREMIUM],
]);

/** The shop promises one card of at least this grade in premium packs, by the number of cards. */
export const guaranteedGrade = (category: number, size: number): Grade | undefined => {
  if (category !== 1) return undefined;
  if (size >= 30) return GRADE.R;
  if (size >= 10) return GRADE.S;
  return size >= 5 ? GRADE.A : undefined;
};
