/** Turns music into numbers: how much louder each range of pitches gets from one moment to the next. */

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

const REVERSED = Uint16Array.from({ length: WINDOW }, (_, index) => {
  let reversed = 0;
  for (let bit = 1; bit < WINDOW; bit *= 2) reversed = reversed * 2 + (index & bit ? 1 : 0);
  return reversed;
});
const TURNS = Float64Array.from({ length: WINDOW }, (_, index) =>
  Math.cos((2 * Math.PI * index) / WINDOW),
);
const HANN = Float64Array.from(
  { length: WINDOW },
  (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / WINDOW),
);

/** A fast Fourier transform in place. */
const transform = (real: Float64Array, imaginary: Float64Array): void => {
  for (let size = 2; size <= WINDOW; size *= 2) {
    const half = size / 2;
    const step = WINDOW / size;
    for (let start = 0; start < WINDOW; start += size) {
      for (let offset = 0; offset < half; offset++) {
        const cosine = TURNS[offset * step] ?? 0;
        // A quarter turn earlier the cosine is the sine
        const sine = -(TURNS[(offset * step + WINDOW * 0.75) % WINDOW] ?? 0);
        const low = start + offset;
        const high = low + half;
        const highReal = real[high] ?? 0;
        const highImaginary = imaginary[high] ?? 0;
        const turnedReal = highReal * cosine - highImaginary * sine;
        const turnedImaginary = highReal * sine + highImaginary * cosine;
        real[high] = (real[low] ?? 0) - turnedReal;
        imaginary[high] = (imaginary[low] ?? 0) - turnedImaginary;
        real[low] = (real[low] ?? 0) + turnedReal;
        imaginary[low] = (imaginary[low] ?? 0) + turnedImaginary;
      }
    }
  }
};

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

/** Listens to the middle and the sides at once, because one transform has room for two sounds. */
export const readSpectra = ({ middle, sides }: Sound) => {
  const frames = Math.ceil(middle.length / HOP);
  const middleEnergy = new Float32Array(frames * BANDS);
  const sidesEnergy = new Float32Array(frames * BANDS);
  const real = new Float64Array(WINDOW);
  const imaginary = new Float64Array(WINDOW);
  for (let frame = 0; frame < frames; frame++) {
    // The middle of the window is the moment it describes
    const start = frame * HOP - WINDOW / 2;
    for (let index = 0; index < WINDOW; index++) {
      const place = REVERSED[index] ?? 0;
      const weight = HANN[index] ?? 0;
      real[place] = (middle[start + index] ?? 0) * weight;
      imaginary[place] = (sides[start + index] ?? 0) * weight;
    }
    transform(real, imaginary);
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
