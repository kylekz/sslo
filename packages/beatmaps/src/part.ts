/** Chooses which part of a song is played in the game. */
import { BANDS, FRAMES_PER_SECOND, readSpectra, SAMPLE_RATE, type Sound } from "./audio.ts";
import { type Beats, findFirstSound } from "./beats.ts";

export interface Part {
  /** Where the first bar begins in the full song, in seconds. It can be a little before the file does. */
  readonly start: number;
  /** How long the music plays before the first bar. */
  readonly pickup: number;
  readonly bars: number;
  readonly barSeconds: number;
  /** How long the music goes on after the last bar, while it fades out. */
  readonly fade: number;
}

/** Original songs begin with a bar of silence, so that the first notes can be seen coming. */
export const SILENT_BARS = 1;
export const secondsOf = ({ bars, barSeconds, fade }: Part): number =>
  (SILENT_BARS + bars) * barSeconds + fade;

/** Most original songs have notes for 60 to 95 seconds. */
const SHORTEST = 60;
const LONGEST = 95;
const FADE = 8;
const BEATS_PER_BAR = 4;

/** How much the sound changes at a moment, comparing the four seconds before it with the four after. */
const changeAt = (levels: Float32Array, second: number): number => {
  const middle = Math.round(second * FRAMES_PER_SECOND);
  const reach = Math.round(4 * FRAMES_PER_SECOND);
  let change = 0;
  for (let band = 0; band < BANDS; band++) {
    let difference = 0;
    for (let step = 0; step < reach; step++)
      difference +=
        (levels[(middle + step) * BANDS + band] ?? 0) -
        (levels[(middle - step - 1) * BANDS + band] ?? 0);
    change += Math.abs(difference / reach);
  }
  return change;
};

/**
 * Takes the song from its first bar to where a new section begins, such as after the first chorus. `skipped` bars are
 * left out before that, for songs with a long intro.
 */
export const choosePart = (
  sound: Sound,
  { bpm, offset }: Beats,
  { skipped = 0, bars }: { readonly skipped?: number; readonly bars?: number | undefined } = {},
): Part => {
  const { middle } = sound;
  const barSeconds = (60 / bpm) * BEATS_PER_BAR;
  const total = middle.length / SAMPLE_RATE;
  const firstSound = findFirstSound(sound);
  const barsBefore = (firstSound - offset) / barSeconds;
  // A little late is still the same bar
  const nextBar = Math.ceil(barsBefore - 0.05);
  const hasPickup = nextBar - barsBefore <= 0.5;
  const start = offset + ((hasPickup ? nextBar : nextBar - 1) + skipped) * barSeconds;
  const { levels } = readSpectra(sound).middle;
  const endings = Array.from({ length: Math.floor((total - start) / barSeconds) }, (_, bar) => bar)
    .filter(
      (bar) =>
        bar % 4 === 0 &&
        bar * barSeconds >= SHORTEST &&
        bar * barSeconds <= Math.min(LONGEST, total - start - FADE),
    )
    .map((bar) => ({ bar, change: changeAt(levels, start + bar * barSeconds) }));
  const [ending] = endings.sort((one, other) => other.change - one.change);
  const chosen = bars ?? ending?.bar ?? Math.floor((total - start) / barSeconds);
  return {
    start,
    pickup: skipped > 0 ? 0 : Math.max(0, start - firstSound),
    bars: chosen,
    barSeconds,
    fade: Math.min(FADE, Math.max(0, total - start - chosen * barSeconds)),
  };
};

export const PREVIEW_SECONDS = 12;

/** The start of the loudest 12 seconds, which is usually the chorus. */
export const findHighlight = ({ middle }: Sound, { start, bars, barSeconds }: Part): number => {
  const loudness = (from: number) => {
    let sum = 0;
    const first = Math.round(from * SAMPLE_RATE);
    for (let index = first; index < first + PREVIEW_SECONDS * SAMPLE_RATE; index++)
      sum += (middle[index] ?? 0) ** 2;
    return sum;
  };
  return Array.from({ length: bars }, (_, bar) => start + bar * barSeconds)
    .filter((from) => from >= 0 && from + PREVIEW_SECONDS <= start + bars * barSeconds)
    .map((from) => ({ from, loud: loudness(from) }))
    .reduce((one, other) => (other.loud > one.loud ? other : one)).from;
};
