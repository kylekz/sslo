/** From the lowest to the highest. The game and our tables count them from 0. */
export const GRADE_LETTERS = ["C", "B", "A", "S", "R"] as const;
export type GradeLetter = (typeof GRADE_LETTERS)[number];
