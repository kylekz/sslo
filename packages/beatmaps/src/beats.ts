/** Finds the speed of a song, and where its beats and bars begin. */
import {
  BANDS,
  findRises,
  FRAMES_PER_SECOND,
  readSpectra,
  SAMPLE_RATE,
  type Sound,
  type Spectrum,
  sumBands,
} from "./audio.ts";
import { EARLY_SECONDS } from "./features.ts";

export interface Beats {
  readonly bpm: number;
  /** When the first bar begins, in seconds. */
  readonly offset: number;
}

const SLOWEST = 80;
const FASTEST = 160;

/** Music in 4/4 repeats on beats, on halves of beats and on quarters of beats. */
const PULSES = [1, 2, 4];
const PLACES = 16;
const PLACES_PER_BEAT = 4;

/** How strongly a curve repeats at a frequency, and where in the cycle its peaks are. */
const pulse = (curve: Float32Array, perSecond: number) => {
  const step = (2 * Math.PI * perSecond) / FRAMES_PER_SECOND;
  // Turning a vector a little each time is much faster than a sine for every frame
  const cosine = Math.cos(step);
  const sine = Math.sin(step);
  let [x, y, real, imaginary] = [1, 0, 0, 0];
  for (const value of curve) {
    real += value * x;
    imaginary += value * y;
    [x, y] = [x * cosine - y * sine, x * sine + y * cosine];
  }
  return { strength: Math.hypot(real, imaginary), phase: Math.atan2(imaginary, real) };
};

const best = (candidates: ReadonlyArray<number>, score: (value: number) => number): number =>
  candidates
    .map((value) => ({ value, score: score(value) }))
    .reduce((one, other) => (other.score > one.score ? other : one)).value;

const range = (from: number, to: number, step: number): ReadonlyArray<number> =>
  Array.from({ length: Math.floor((to - from) / step + 1.5) }, (_, index) => from + index * step);

/** Removes slow changes, so that loud parts do not count more than quiet ones. */
const sharpen = (curve: Float32Array): Float32Array => {
  const reach = Math.round(FRAMES_PER_SECOND / 2);
  const sharp = new Float32Array(curve.length);
  let sum = 0;
  for (let index = 0; index < curve.length + reach; index++) {
    sum += (curve[index] ?? 0) - (curve[index - 2 * reach - 1] ?? 0);
    const middle = index - reach;
    const mean = sum / (2 * reach + 1);
    if (middle >= 0) sharp[middle] = Math.max(0, (curve[middle] ?? 0) - mean) / (mean + 1);
  }
  return sharp;
};

const findBpm = (curve: Float32Array): number => {
  const score = (bpm: number) =>
    PULSES.reduce((sum, times) => sum + pulse(curve, (times * bpm) / 60).strength, 0);
  const rough = best(range(SLOWEST, FASTEST, 0.25), score);
  const fine = best(range(rough - 0.4, rough + 0.4, 0.01), score);
  // Studios work with whole numbers, and sometimes with halves
  const whole = Math.round(fine * 2) / 2;
  return Math.abs(fine - whole) < 0.06 ? whole : fine;
};

/** For each band, how its rises are shared out between the 16 places of a bar. */
const shareOut = (
  rises: Spectrum,
  offset: number,
  quarter: number,
): ReadonlyArray<ReadonlyArray<number>> =>
  range(0, BANDS - 1, 1).map((band) => {
    const curve = sharpen(sumBands(rises, band, band + 1));
    const sums = Array.from({ length: PLACES }, () => 0);
    for (let place = 0; ; place++) {
      const frame = Math.round((offset + place * quarter) * FRAMES_PER_SECOND);
      if (frame >= curve.length) break;
      sums[place % PLACES] =
        (sums[place % PLACES] ?? 0) +
        Math.max(curve[frame - 1] ?? 0, curve[frame] ?? 0, curve[frame + 1] ?? 0);
    }
    const total = sums.reduce((sum, value) => sum + value, 0);
    return sums.map((value) => (total === 0 ? 0 : value / total));
  });

/** Where bass and voices are, and where the snare drum and the cymbals are. */
const LOW = range(0, 11, 1);
const HIGH = range(17, 21, 1);
const ALL = range(0, BANDS - 1, 1);

/** The share of the loudest sample above which something can be heard. */
const AUDIBLE = 0.01;

export const findFirstSound = ({ middle }: Sound): number => {
  const loudest = middle.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
  return middle.findIndex((sample) => Math.abs(sample) > AUDIBLE * loudest) / SAMPLE_RATE;
};

/** Whether a time is close to a beat, or to another place that is some part of a beat away from it. */
const isNear = (beats: number, place: number, tolerance: number): boolean =>
  Math.abs(beats - place - Math.round(beats - place)) < tolerance;

/** Slower songs than this can be twice as fast. */
const DOUBLED_BELOW = 100;

const findBeat = (rises: Spectrum, curve: Float32Array, bpm: number) => {
  const quarter = 60 / bpm / PLACES_PER_BEAT;
  const turn = pulse(curve, 1 / quarter).phase / (2 * Math.PI);
  const first = (turn - Math.floor(turn)) * quarter;
  const shares = shareOut(rises, first, quarter);
  const sum = (bands: ReadonlyArray<number>, place: number) =>
    bands.reduce((total, band) => total + (shares[band]?.[place % PLACES] ?? 0), 0);
  // Of the four quarters of a beat, most happens on the first
  const place = best(range(0, PLACES_PER_BEAT - 1, 1), (candidate) =>
    range(0, 3, 1).reduce(
      (total, index) => total + sum(ALL, candidate + index * PLACES_PER_BEAT),
      0,
    ),
  );
  return { offset: first + place * quarter + EARLY_SECONDS, place, sum };
};

export const findBeats = (sound: Sound, knownBpm?: number): Beats => {
  const rises = findRises(readSpectra(sound).middle);
  const curve = sharpen(sumBands(rises));
  const firstSound = findFirstSound(sound);
  let bpm = knownBpm ?? findBpm(curve);
  let found = findBeat(rises, curve, bpm);
  const beatsBefore = () => ((firstSound - found.offset) * bpm) / 60;
  if (knownBpm === undefined && bpm < DOUBLED_BELOW && isNear(beatsBefore(), 0.5, 0.06)) {
    // Songs do not begin between two beats, so this one has a beat there too
    bpm *= 2;
    found = findBeat(rises, curve, bpm);
  }
  const { offset, place, sum } = found;
  if (isNear(beatsBefore(), 0, 0.12))
    return { bpm, offset: offset + (Math.round(beatsBefore()) * 60) / bpm };
  // Bass and new chords come on the first beat of a bar, and the snare drum on the second and fourth
  const bar = best(range(0, 3, 1), (index) => {
    const at = place + index * PLACES_PER_BEAT;
    return (
      sum(LOW, at) + (sum(HIGH, at + PLACES_PER_BEAT) + sum(HIGH, at + 3 * PLACES_PER_BEAT)) / 2
    );
  });
  return { bpm, offset: offset + (bar * 60) / bpm };
};
