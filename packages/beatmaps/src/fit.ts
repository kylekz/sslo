/** Checks whether the notes of a chart fit its music: whether something can be heard where they are. */
import { SAMPLE_RATE, type Sound } from "./audio.ts";
import { type Chart, PLACES, swingOf } from "./chart.ts";
import { makeEar } from "./pitches.ts";
import { nearestPlace, tickOf, TICKS_PER_BEAT } from "./seq.ts";

const STEP = 0.005;

/** Drums and everything else that starts suddenly. */
const HITS = {
  hear: makeEar({ window: 1_024, lowest: 40, octaves: 8, perOctave: 6 }),
  /** Steps between the two moments it compares. */
  lag: 2,
  /** Steps a sound can be away from its note. */
  reach: 3,
};
/** New notes of voices and instruments, also when they start softly. */
const TONES = {
  hear: makeEar({ window: 4_096, lowest: 200, octaves: 4, perOctave: 24 }),
  lag: 6,
  reach: 5,
};
type Kind = typeof HITS;

/** How much gets louder at each step. A pitch that only moves a little is not new. */
const findStarts = ({ hear, lag }: Kind, samples: Float32Array): Float32Array => {
  const steps = Math.floor(samples.length / SAMPLE_RATE / STEP);
  const levels = Array.from({ length: steps }, (_, step) =>
    hear(samples, step * STEP).map((loudness) => Math.log10(1 + loudness)),
  );
  return Float32Array.from(levels, (now, step) => {
    const before = levels[step - lag];
    if (before === undefined) return 0;
    let sum = 0;
    for (const [pitch, level] of now.entries()) {
      const earlier = Math.max(before[pitch - 1] ?? 0, before[pitch] ?? 0, before[pitch + 1] ?? 0);
      sum += Math.max(0, level - earlier);
    }
    return sum;
  });
};

const NEIGHBOURS = Math.round(1.5 / STEP);
/** Louder than this makes no difference. */
const CLEAR = 8;

/** Compares each step with the three seconds around it, so that quiet parts count as much as loud ones. */
const compareWithNeighbours = (starts: Float32Array): Float32Array => {
  const compared = new Float32Array(starts.length);
  let sum = 0;
  for (let index = 0; index < starts.length + NEIGHBOURS; index++) {
    sum += (starts[index] ?? 0) - (starts[index - 2 * NEIGHBOURS - 1] ?? 0);
    const step = index - NEIGHBOURS;
    if (step >= 0)
      compared[step] = Math.min(CLEAR, (starts[step] ?? 0) / (sum / (2 * NEIGHBOURS + 1) + 0.001));
  }
  return compared;
};

const loudestNear = (curve: Float32Array, second: number, reach: number): number => {
  const step = Math.round(second / STEP);
  let loudest = 0;
  for (let index = step - reach; index <= step + reach; index++)
    loudest = Math.max(loudest, curve[index] ?? 0);
  return loudest;
};

/** How often a place from the first group is louder than one from the second. By chance, it is 0.5. */
const compareGroups = (some: ReadonlyArray<number>, others: ReadonlyArray<number>): number => {
  let louder = 0;
  for (const one of some)
    for (const other of others) louder += one > other ? 1 : one === other ? 0.5 : 0;
  return louder / (some.length * others.length);
};

/** Songs fade out here, so there is little to hear. */
const ENDING_SECONDS = 4;
/** Bars that are looked at together, to find the place that fits least. */
const PART_BARS = 4;
const BEATS_PER_BAR = 4;
/** With fewer notes than this, chance decides too much. */
const FEWEST_NOTES = 8;

export interface Fit {
  /** From 0 to 1. The original songs have about 0.85. With notes in random places it would be 0.5. */
  readonly score: number;
  /** How much later the music is than the notes, in milliseconds. Usually -5, because long windows hear sounds early. */
  readonly delay: number;
  /** The four bars that fit least, in seconds from the start. */
  readonly weakest: { readonly score: number; readonly from: number; readonly until: number };
}

/** Listening takes a second or two, so the charts of a song share it. */
export const makeFitCheck = ({ middle }: Sound) => {
  const hits = compareWithNeighbours(findStarts(HITS, middle));
  const tones = compareWithNeighbours(findStarts(TONES, middle));
  const seconds = middle.length / SAMPLE_RATE;

  return ({ tempos, notes }: Pick<Chart, "tempos" | "notes">): Fit => {
    const [tempo] = tempos;
    if (tempo === undefined || tempos.length > 1)
      throw new Error("only songs with one tempo can be checked");
    const places = PLACES[swingOf(notes)];
    const secondsOf = (tick: number) => ((tick / TICKS_PER_BEAT) * 60) / tempo.bpm;
    const timeOf = (slot: number) => secondsOf(tickOf(slot, places));
    const ticks = [...new Set(notes.map(({ tick }) => tick))].filter(
      (tick) => secondsOf(tick) < seconds - ENDING_SECONDS,
    );
    const times = ticks.map(secondsOf);
    const used = new Set(ticks.map((tick) => nearestPlace(tick, places)));
    const first = Math.min(...used);
    const last = Math.max(...used);

    /** Compares the places with notes with those without, between two of them. */
    const scoreOf = (from: number, until: number): number | undefined => {
      const withNote: Array<number> = [];
      const without: Array<number> = [];
      for (let slot = Math.max(from, first); slot < Math.min(until, last + 1); slot++)
        (used.has(slot) ? withNote : without).push(
          loudestNear(hits, timeOf(slot), HITS.reach) +
            loudestNear(tones, timeOf(slot), TONES.reach),
        );
      return withNote.length < FEWEST_NOTES || without.length < FEWEST_NOTES
        ? undefined
        : compareGroups(withNote, without);
    };

    const score = scoreOf(first, last + 1);
    if (score === undefined) throw new Error("there are too few notes to check");
    const partSlots = PART_BARS * BEATS_PER_BAR * places.length;
    const parts = Array.from({ length: Math.ceil(last / partSlots) }, (_, part) => ({
      score: scoreOf(part * partSlots, (part + 1) * partSlots) ?? 1,
      from: timeOf(part * partSlots),
      until: Math.min(seconds, timeOf((part + 1) * partSlots)),
    }));

    const heardAfter = (steps: number) =>
      times.reduce((sum, time) => sum + (hits[Math.round(time / STEP) + steps] ?? 0), 0);
    const delay = Array.from({ length: 41 }, (_, index) => index - 20)
      .map((steps) => ({ steps, heard: heardAfter(steps) }))
      .reduce((one, other) => (other.heard > one.heard ? other : one)).steps;

    return {
      score,
      delay: Math.round(delay * STEP * 1_000),
      weakest: parts.reduce((one, other) => (other.score < one.score ? other : one)),
    };
  };
};
