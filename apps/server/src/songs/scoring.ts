import type { Deck, Difficulty, Stars } from "@sslo/database/types";
import type { Song } from "../catalog/Catalog.ts";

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

/** The short form the client shows next to a record. */
export const deckView = (deck: Deck) =>
  deck.map(({ cardCode, grade, level }) => ({ c: cardCode, g: grade, l: level }));

/** Notes that are not in the result count as missed, so leaving them out gains nothing. */
export const countMissed = (song: Song, difficulty: Difficulty, judgements: Judgements): number =>
  noteCount(song, difficulty) - countNotes(judgements) + judgements.miss;

/** Only a miss ends a combo in this game. Holds add to it as well, so it can be higher than the number of notes. */
export const isFullCombo = (
  song: Song,
  difficulty: Difficulty,
  { maxCombo, ...judgements }: Judgements & { readonly maxCombo: number },
): boolean =>
  countMissed(song, difficulty, judgements) === 0 && maxCombo >= noteCount(song, difficulty);

/** 1 to 3 stars, by the share of notes missed. Finishing a song always earns one. */
export const starsFor = (song: Song, difficulty: Difficulty, judgements: Judgements): Stars => {
  const missed = (100 * countMissed(song, difficulty, judgements)) / noteCount(song, difficulty);
  if (missed <= song.threeStarMaxMiss) return 3;
  return missed <= song.twoStarMaxMiss ? 2 : 1;
};

export const isAllPerfect = (
  song: Song,
  difficulty: Difficulty,
  { superPerfect }: Judgements,
): boolean => superPerfect === noteCount(song, difficulty);

/** A song counts for the monthly record from this score on. The client has it with each song, and all have the same. */
export const MONTHLY_RECORD_SCORE = 3_000_000;

const SCORE = {
  /** Points for all notes of a song at the hardest difficulty with an empty deck. */
  base: 30_000,
  perCardPoint: 10_000,
  difficulty: [0.8, 0.9, 1],
  /** What a full deck of one theme at the highest grade adds before the first note. */
  bestDeckBonus: 620_000,
  /** The most that a long combo adds to each note. */
  bestCombo: 0.9,
  /** Release anniversaries and members' birthdays add a few percent each. */
  bestCelebration: 1.1,
} as const;

/**
 * A score that nobody can beat with these cards and judgements. It is generous, because the client's own bonuses are
 * only known roughly and an honest score must never be refused.
 */
export const highestScore = (
  song: Song,
  difficulty: Difficulty,
  deck: Deck,
  judgements: Judgements,
): number => {
  const { good, perfect, superPerfect } = judgements;
  const bestCard = Math.max(0, ...deck.map((card) => card.score));
  const perNote =
    ((SCORE.base + SCORE.perCardPoint * bestCard) / noteCount(song, difficulty)) *
    SCORE.difficulty[difficulty];
  const weight =
    0.5 * good + perfect + 2 * superPerfect + SCORE.bestCombo * (good + perfect + superPerfect);
  return Math.ceil(SCORE.bestCelebration * (SCORE.bestDeckBonus + perNote * weight));
};

/** How the client stores stars: 0 to 2 for easy, 3 to 5 for normal and 6 to 8 for hard. */
export const starGrade = (difficulty: Difficulty, stars: Stars): number =>
  difficulty * 3 + stars - 1;

const REWARD = {
  base: 165,
  scorePerPoint: 15_000,
  /** For easy, normal and hard. */
  bonus: [18, 45, 90],
} as const;

/** The formula the client uses to announce the reward. Whether the original server used the same one is not known. */
export const rhythmPointsFor = (
  difficulty: Difficulty,
  result: Judgements & { readonly score: number },
): number => {
  const { good, perfect, superPerfect } = result;
  const best = Math.max(good, perfect, superPerfect);
  const weight = best === superPerfect ? 2 : best === perfect ? 1 : 0.5;
  return Math.ceil(
    result.score / REWARD.scorePerPoint + REWARD.base + weight * REWARD.bonus[difficulty],
  );
};
