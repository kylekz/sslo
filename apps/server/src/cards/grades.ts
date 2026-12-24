import { GRADE_LETTERS } from "@sslo/content/catalog";
import type { Grade } from "@sslo/database/types";

export const GRADE = { C: 0, B: 1, A: 2, S: 3, R: 4 } as const;

const LEVELS_PER_GRADE = 5;

export const maxLevel = (grade: Grade): number => (grade === GRADE.R ? 50 : LEVELS_PER_GRADE);

/** The row of the balance table with the stats for a grade and level. */
export const statsCode = (grade: Grade, level: number): number =>
  grade * LEVELS_PER_GRADE + level - 1;

/** The column of the upgrade table for a grade and level, such as C5. */
export const upgradeColumn = (grade: Grade, level: number): string =>
  `${GRADE_LETTERS[grade]}${level}`;

export const nextGrade = (grade: Grade): Grade => {
  switch (grade) {
    case GRADE.C:
      return GRADE.B;
    case GRADE.B:
      return GRADE.A;
    case GRADE.A:
      return GRADE.S;
    default:
      return GRADE.R;
  }
};
