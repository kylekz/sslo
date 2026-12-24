/** Turns music into numbers: how much louder each range of pitches gets from one moment to the next. */
import { makeFourier } from "./fourier.ts";

export const SAMPLE_RATE = 22_050;
const WINDOW = 1_024;
/** Moments are 5.8 ms apart. */
const HOP = 128;
export const FRAMES_PER_SECOND = SAMPLE_RATE / HOP;

const LOWEST_PITCH = 40;
const HIGHEST_PITCH = 10_000;
export const BANDS = 24;

export interface Sound {
  /** What both speakers play, which is where voices and drums are. */
  readonly middle: Float32Array;
  /** What differs between the speakers, such as backing vocals and synthesizers. */
  readonly sides: Float32Array;
}

/** Both speakers, at SAMPLE_RATE. */
export const toSound = (left: Float32Array, right: Float32Array): Sound => ({
  middle: left.map((sample, index) => (sample + (right[index] ?? 0)) / 2),
  sides: left.map((sample, index) => (sample - (right[index] ?? 0)) / 2),
});

const transform = makeFourier(WINDOW);

/** The band each frequency belongs to, spaced evenly to the ear. */
const BAND_OF = Int16Array.from({ length: WINDOW / 2 }, (_, bin) => {
  const pitch = (bin * SAMPLE_RATE) / WINDOW;
  const place = Math.log(pitch / LOWEST_PITCH) / Math.log(HIGHEST_PITCH / LOWEST_PITCH);
  return bin === 0 || place >= 1 ? -1 : Math.floor(Math.max(0, place) * BANDS);
});

/** The loudness of each band at each moment, on a scale close to how it sounds. */
export interface Spectrum {
  readonly frames: number;
  /** One row of all bands after another. */
  readonly levels: Float32Array;
}

const toLevels = (energies: Float32Array): Float32Array =>
  energies.map((energy) => Math.log1p(100 * Math.sqrt(energy)));

/** Listens to the middle and the sides at once, and then takes them apart again. */
export const readSpectra = ({ middle, sides }: Sound) => {
  const frames = Math.ceil(middle.length / HOP);
  const middleEnergy = new Float32Array(frames * BANDS);
  const sidesEnergy = new Float32Array(frames * BANDS);
  for (let frame = 0; frame < frames; frame++) {
    // The middle of the window is the moment it describes
    const { real, imaginary } = transform(frame * HOP - WINDOW / 2, middle, sides);
    for (let bin = 1; bin < WINDOW / 2; bin++) {
      const band = BAND_OF[bin] ?? -1;
      if (band < 0) continue;
      const index = frame * BANDS + band;
      const [x, y] = [real[bin] ?? 0, imaginary[bin] ?? 0];
      const [mirrorX, mirrorY] = [real[WINDOW - bin] ?? 0, imaginary[WINDOW - bin] ?? 0];
      middleEnergy[index] =
        (middleEnergy[index] ?? 0) + ((x + mirrorX) ** 2 + (y - mirrorY) ** 2) / 4;
      sidesEnergy[index] =
        (sidesEnergy[index] ?? 0) + ((y + mirrorY) ** 2 + (x - mirrorX) ** 2) / 4;
    }
  }
  return {
    middle: { frames, levels: toLevels(middleEnergy) } satisfies Spectrum,
    sides: { frames, levels: toLevels(sidesEnergy) } satisfies Spectrum,
  };
};

/** Half the time a window needs to notice a sound. Found with a file of clicks. */
const LAG = 3;

/** How much each band rises at each moment. New notes and drums stand out as peaks. */
export const findRises = ({ frames, levels }: Spectrum): Spectrum => {
  const rises = new Float32Array(levels.length);
  for (let frame = LAG; frame < frames - LAG; frame++)
    for (let band = 0; band < BANDS; band++) {
      const after = levels[(frame + LAG) * BANDS + band] ?? 0;
      const before = levels[(frame - LAG) * BANDS + band] ?? 0;
      rises[frame * BANDS + band] = Math.max(0, after - before);
    }
  return { frames, levels: rises };
};

/** Adds up some bands into one curve. */
export const sumBands = ({ frames, levels }: Spectrum, from = 0, to = BANDS): Float32Array => {
  const sum = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++)
    for (let band = from; band < to; band++)
      sum[frame] = (sum[frame] ?? 0) + (levels[frame * BANDS + band] ?? 0);
  return sum;
};
