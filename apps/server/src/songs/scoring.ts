import type { Song } from "../catalog/Catalog.ts";

/** The client's numbers for easy, normal and hard. */
export type Difficulty = 0 | 1 | 2;

export type Stars = 1 | 2 | 3;

export type Judgements = {
  readonly miss: number;
  readonly good: number;
  readonly perfect: number;
  readonly superPerfect: number;
};

export const noteCount = (song: Song, difficulty: Difficulty): number =>
  [song.easyPatternCount, song.normalPatternCount, song.hardPatternCount][difficulty] ?? 0;

export const countNotes = ({ miss, good, perfect, superPerfect }: Judgements): number =>
  miss + good + perfect + superPerfect;

/** 1 to 3 stars, by the share of notes missed. Finishing a song always earns one. */
export const starsFor = (song: Song, judgements: Judgements): Stars => {
  const missed = (100 * judgements.miss) / Math.max(1, countNotes(judgements));
  if (missed <= song.threeStarMaxMiss) return 3;
  return missed <= song.twoStarMaxMiss ? 2 : 1;
};

export const isAllPerfect = ({ miss, good, perfect }: Judgements): boolean => miss + good + perfect === 0;

/** How the client stores stars: 0 to 2 for easy, 3 to 5 for normal and 6 to 8 for hard. */
export const starGrade = (difficulty: Difficulty, stars: Stars): number => difficulty * 3 + stars - 1;

const REWARD = {
  base: 165,
  scorePerPoint: 15_000,
  /** For easy, normal and hard. */
  bonus: [18, 45, 90],
} as const;

/** The formula the client uses to announce the reward. Whether the original server used the same one is not known. */
export const rhythmPointsFor = (difficulty: Difficulty, result: Judgements & { readonly score: number }): number => {
  const { good, perfect, superPerfect } = result;
  const best = Math.max(good, perfect, superPerfect);
  const weight = best === superPerfect ? 2 : best === perfect ? 1 : 0.5;
  return Math.ceil(result.score / REWARD.scorePerPoint + REWARD.base + weight * REWARD.bonus[difficulty]);
};
