/** Describes each quarter of a beat of a song by what can be heard there, for the model that places notes. */
import {
  BANDS,
  findRises,
  FRAMES_PER_SECOND,
  readSpectra,
  type Sound,
  type Spectrum,
} from "./audio.ts";
import { TICKS_PER_BEAT } from "./seq.ts";

/** Notes go on quarters of a beat, where 95% of the original ones are. */
const STRAIGHT = 4;
/** In swung songs the off-beat comes late. The original studio put it on thirds too, in "365" and "Valentine Girl". */
const SWUNG = 3;
const BEATS_PER_BAR = 4;
export const TICKS_PER_SLOT = TICKS_PER_BEAT / STRAIGHT;

export const slotsPerBeat = (isSwung: boolean): number => (isSwung ? SWUNG : STRAIGHT);

/** Neighbouring bands are put together into this many groups. */
const MIDDLE_GROUPS = 8;
const SIDE_GROUPS = 4;
/** Each slot also knows how its neighbours sound. */
const REACH = 3;
/** The same place some beats away. */
const ECHOES = [-BEATS_PER_BAR, -1, 1, BEATS_PER_BAR];

const GROUPS = MIDDLE_GROUPS + SIDE_GROUPS;
export const FEATURES =
  GROUPS * (2 * REACH + 1) + MIDDLE_GROUPS + ECHOES.length + 4 + BEATS_PER_BAR * STRAIGHT;

export interface Slots {
  readonly count: number;
  readonly seconds: number;
  readonly isSwung: boolean;
  /** One row of features after another. */
  readonly rows: Float32Array;
}

/** Rises show up this much before the beat in the original songs, whose charts we know. */
export const EARLY_SECONDS = 0.008;

/** A table with one row for each slot, where 1 is what a column usually has in this song. */
const normalize = (table: Float32Array, columns: number): Float32Array => {
  const count = table.length / columns;
  for (let column = 0; column < columns; column++) {
    let sum = 0;
    for (let row = 0; row < count; row++) sum += table[row * columns + column] ?? 0;
    const mean = sum / count + 1e-6;
    for (let row = 0; row < count; row++) {
      const index = row * columns + column;
      table[index] = Math.min(8, (table[index] ?? 0) / mean);
    }
  }
  return table;
};

const groupBands = ({ frames, levels }: Spectrum, groups: number): Float32Array => {
  const grouped = new Float32Array(frames * groups);
  const size = BANDS / groups;
  for (let frame = 0; frame < frames; frame++)
    for (let band = 0; band < BANDS; band++) {
      const index = frame * groups + Math.floor(band / size);
      grouped[index] = (grouped[index] ?? 0) + (levels[frame * BANDS + band] ?? 0);
    }
  return grouped;
};

export interface Grid {
  readonly bpm: number;
  /** When the first bar begins, in seconds. */
  readonly offset: number;
  readonly beats: number;
  /** Whether the off-beats come late, as in a shuffle. */
  readonly isSwung?: boolean;
}

/** What can be heard in each slot: how much sounds rise at its start, and how loud they are until the next one. */
const listenAt = (sound: Sound, { bpm, offset, beats, isSwung = false }: Grid) => {
  const count = beats * slotsPerBeat(isSwung);
  const slotFrames = (60 / bpm / slotsPerBeat(isSwung)) * FRAMES_PER_SECOND;
  const frameOf = (slot: number): number =>
    Math.round((offset - EARLY_SECONDS) * FRAMES_PER_SECOND + slot * slotFrames);

  const { middle, sides } = readSpectra(sound);
  const onsets = new Float32Array(count * GROUPS);
  const readOnsets = (spectrum: Spectrum, groups: number, firstColumn: number): void => {
    const curve = groupBands(findRises(spectrum), groups);
    for (let slot = 0; slot < count; slot++)
      for (let group = 0; group < groups; group++) {
        let peak = 0;
        for (let frame = frameOf(slot) - 2; frame <= frameOf(slot) + 2; frame++)
          peak = Math.max(peak, curve[frame * groups + group] ?? 0);
        onsets[slot * GROUPS + firstColumn + group] = peak;
      }
  };
  readOnsets(middle, MIDDLE_GROUPS, 0);
  readOnsets(sides, SIDE_GROUPS, MIDDLE_GROUPS);

  const levels = groupBands(middle, MIDDLE_GROUPS);
  const loudness = new Float32Array(count * MIDDLE_GROUPS);
  for (let slot = 0; slot < count; slot++) {
    const [from, until] = [frameOf(slot), frameOf(slot + 1)];
    for (let group = 0; group < MIDDLE_GROUPS; group++) {
      let sum = 0;
      for (let frame = from; frame < until; frame++)
        sum += levels[frame * MIDDLE_GROUPS + group] ?? 0;
      loudness[slot * MIDDLE_GROUPS + group] = sum / (until - from);
    }
  }
  return {
    count,
    onsets: normalize(onsets, GROUPS),
    loudness: normalize(loudness, MIDDLE_GROUPS),
  };
};

const averageRows = (table: Float32Array, columns: number): Float32Array =>
  Float32Array.from({ length: table.length / columns }, (_, row) => {
    let sum = 0;
    for (let column = 0; column < columns; column++) sum += table[row * columns + column] ?? 0;
    return sum / columns;
  });

export const describeSlots = (sound: Sound, grid: Grid): Slots => {
  const { isSwung = false } = grid;
  const perBeat = slotsPerBeat(isSwung);
  const perBar = BEATS_PER_BAR * perBeat;
  const { count, onsets, loudness } = listenAt(sound, grid);
  const totals = averageRows(onsets, GROUPS);
  const loudnesses = averageRows(loudness, MIDDLE_GROUPS);
  const rows = new Float32Array(count * FEATURES);
  for (let slot = 0; slot < count; slot++) {
    let index = slot * FEATURES;
    for (let place = (slot - REACH) * GROUPS; place < (slot + REACH + 1) * GROUPS; place++)
      rows[index++] = onsets[place] ?? 0;
    for (let group = 0; group < MIDDLE_GROUPS; group++)
      rows[index++] = loudness[slot * MIDDLE_GROUPS + group] ?? 0;
    for (const echo of ECHOES) rows[index++] = totals[slot + echo * perBeat] ?? 0;
    rows[index++] = loudnesses[slot] ?? 0;
    // Fast songs have fewer notes between their beats
    rows[index++] = grid.bpm / 100 - 1;
    // Songs begin and end with a few bars without notes
    rows[index++] = Math.min(1, slot / (4 * perBar));
    rows[index++] = Math.min(1, (count - slot) / (8 * perBar));
    // The late off-beat is what the half of a beat is in other songs
    const beat = Math.floor((slot % perBar) / perBeat);
    rows[index + beat * STRAIGHT + (slot % perBeat)] = 1;
  }
  return { count, seconds: (grid.beats * 60) / grid.bpm, isSwung, rows };
};
