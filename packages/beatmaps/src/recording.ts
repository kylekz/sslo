/** Checks the files of a song before they go into the game. */
import { type Chart, countNotes, findFaults, fromSeq, lengthOf, type Level } from "./chart.ts";
import { decodeSeq, TICKS_PER_BEAT } from "./seq.ts";

const SAMPLE_RATE = 44_100;
const SPEAKERS = 2;
const PAGE = "OggS";
const VORBIS = "\u0001vorbis";
/** Where a page says how many samples there are up to its end, and in how many segments it is. */
const GRANULE_AT = 6;
const SEGMENTS_AT = 26;

const textAt = (bytes: Uint8Array, at: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** How long an audio file is, or undefined if the game cannot play it. It only knows stereo Ogg Vorbis with 44.1 kHz. */
export const secondsOfAudio = (bytes: Uint8Array): number | undefined => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (textAt(bytes, 0, 4) !== PAGE) return undefined;
  const header = SEGMENTS_AT + 1 + (bytes[SEGMENTS_AT] ?? 0);
  if (bytes.length < header + 16 || textAt(bytes, header, VORBIS.length) !== VORBIS)
    return undefined;
  if (view.getUint8(header + 11) !== SPEAKERS) return undefined;
  if (view.getUint32(header + 12, true) !== SAMPLE_RATE) return undefined;
  for (let at = bytes.length - SEGMENTS_AT; at > 0; at--)
    if (bytes[at] === PAGE.charCodeAt(0) && textAt(bytes, at, 4) === PAGE)
      return Number(view.getBigInt64(at + GRANULE_AT, true)) / SAMPLE_RATE;
  return undefined;
};

/** When the game stops the song, in seconds. */
export const secondsOfChart = ({ tempos }: Pick<Chart, "tempos">): number =>
  tempos.reduce((sum, { ticks, bpm }) => sum + (ticks / TICKS_PER_BEAT / bpm) * 60, 0);

/** Reads a chart for a level, or returns undefined if the game could not play it there. */
export const readChart = (bytes: Uint8Array, level: Level): Chart | undefined => {
  try {
    const chart = fromSeq(decodeSeq(bytes));
    const isUsable =
      chart.level === level &&
      chart.tempos.length === 1 &&
      lengthOf(chart.tempos) > 0 &&
      countNotes(chart.notes) > 0 &&
      findFaults(chart).length === 0;
    return isUsable ? chart : undefined;
  } catch {
    // Any other file runs out of bytes, or has a layout that nobody knows
    return undefined;
  }
};

/** Original charts end up to 5 seconds after their audio, and one a little before it. */
const LONGEST_REST = 6;

/** Whether a chart belongs to an audio file, as far as their lengths can tell. */
export const isSameSong = (audioSeconds: number, chart: Chart): boolean => {
  const rest = secondsOfChart(chart) - audioSeconds;
  return rest > -1 && rest < LONGEST_REST;
};
