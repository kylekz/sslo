/** Checks on which of four beats the bars of a song begin. findBeats in beats.ts is quicker, and wrong more often. */
import { BANDS, FRAMES_PER_SECOND, readSpectra, SAMPLE_RATE, type Sound } from "./audio.ts";
import type { Beats } from "./beats.ts";
import { makeEar } from "./pitches.ts";

const BEATS_PER_BAR = 4;
const SEMITONES = 12;
/** Half a semitone, because a band should have its pitch in the middle. */
const CENTRE = 2 ** (-1 / 24);

const hearChord = makeEar({ window: 4_096, lowest: 130.8 * CENTRE, octaves: 4, perOctave: 12 });
const hearBass = makeEar({ window: 8_192, lowest: 41.2 * CENTRE, octaves: 2, perOctave: 12 });

/** The same tone in all octaves together. */
const fold = (pitches: Float32Array): ReadonlyArray<number> =>
  Array.from({ length: SEMITONES }, (_, tone) =>
    pitches.reduce((sum, loudness, pitch) => sum + (pitch % SEMITONES === tone ? loudness : 0), 0),
  );

const centre = (values: ReadonlyArray<number>): ReadonlyArray<number> => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.map((value) => value - mean);
};

const add = (one: ReadonlyArray<number>, other: ReadonlyArray<number>): ReadonlyArray<number> =>
  one.map((value, index) => value + (other[index] ?? 0));

const lengthOf = (values: ReadonlyArray<number>): number => Math.hypot(...values);

/** 0 for the same direction, 1 if they have nothing in common, and 2 for opposites. */
const difference = (one: ReadonlyArray<number>, other: ReadonlyArray<number>): number =>
  1 -
  one.reduce((sum, value, index) => sum + value * (other[index] ?? 0), 0) /
    (lengthOf(one) * lengthOf(other) + 1e-9);

export interface FirstBeat {
  /** How many beats later the bars begin than they were thought to: 0, 1, 2 or 3. */
  readonly move: number;
  /** How far this beat is ahead of the second best. */
  readonly lead: number;
}

/** Chords, bass notes and whole sections of a song mostly change at the start of a bar. */
export const findFirstBeat = (sound: Sound, { bpm, offset }: Beats): FirstBeat => {
  const beat = 60 / bpm;
  const { levels } = readSpectra(sound).middle;
  const count = Math.floor((sound.middle.length / SAMPLE_RATE - offset) / beat) - 1;
  const beats = Array.from({ length: count }, (_, index) => offset + index * beat);

  const chords = beats.map((start) => {
    const [early = [], late = []] = [0.12, 0.5].map((part) => {
      const heard = hearChord(sound.middle, start + part * beat);
      const tones = centre(fold(heard.map((loudness) => Math.log1p(3 * loudness))));
      const length = lengthOf(tones) + 1e-9;
      return tones.map((tone) => tone / length);
    });
    return add(early, late);
  });
  const basses = beats.map((start) => fold(hearBass(sound.middle, start + 0.15 * beat)));
  const loudness = beats.map((start) => {
    const from = Math.max(0, Math.round(start * FRAMES_PER_SECOND));
    const until = Math.round((start + beat) * FRAMES_PER_SECOND);
    return Array.from({ length: BANDS }, (_, band) => {
      let sum = 0;
      for (let frame = from; frame < until; frame++) sum += levels[frame * BANDS + band] ?? 0;
      return sum / (until - from);
    });
  });

  /** How much something changes at each beat of the bar, as a share of all four. */
  const changesOf = (
    looks: ReadonlyArray<ReadonlyArray<number>>,
    reach: number,
    compare: (before: ReadonlyArray<number>, after: ReadonlyArray<number>) => number,
  ): ReadonlyArray<number> => {
    const sums = Array.from({ length: BEATS_PER_BAR }, () => 0);
    for (let index = reach; index + reach <= looks.length; index++) {
      const place = index % BEATS_PER_BAR;
      sums[place] =
        (sums[place] ?? 0) +
        compare(
          looks.slice(index - reach, index).reduce(add),
          looks.slice(index, index + reach).reduce(add),
        );
    }
    const total = sums.reduce((sum, value) => sum + value, 0) + 1e-9;
    return sums.map((value) => (BEATS_PER_BAR * value) / total);
  };
  const hints = [
    changesOf(chords, 2, difference),
    changesOf(basses, 2, difference),
    changesOf(loudness, 4, (before, after) =>
      after.reduce((sum, value, band) => sum + Math.abs(value - (before[band] ?? 0)), 0),
    ),
  ];
  const [first, second] = hints
    .reduce(add)
    .map((score, move) => ({ score, move }))
    .sort((one, other) => other.score - one.score);
  return first === undefined || second === undefined
    ? { move: 0, lead: 0 }
    : { move: first.move, lead: first.score - second.score };
};
