/**
 * Hears how loud each pitch is at a moment. The checks use this instead of audio.ts, which places the notes: with the
 * same ears, they would repeat its mistakes.
 */
import { SAMPLE_RATE } from "./audio.ts";
import { makeFourier } from "./fourier.ts";

interface Ear {
  /** How many samples it hears at once. Many tell pitches apart, and few tell moments apart. */
  readonly window: number;
  /** The lowest pitch, in Hz. */
  readonly lowest: number;
  readonly octaves: number;
  readonly perOctave: number;
}

export const makeEar = ({ window, lowest, octaves, perOctave }: Ear) => {
  const transform = makeFourier(window);
  const binOf = (pitch: number) =>
    Math.max(1, Math.round((lowest * 2 ** (pitch / perOctave) * window) / SAMPLE_RATE));
  const pitches = Array.from({ length: octaves * perOctave }, (_, pitch) => ({
    from: binOf(pitch),
    until: Math.max(binOf(pitch) + 1, binOf(pitch + 1)),
  }));
  return (samples: Float32Array, second: number): Float32Array => {
    const { real, imaginary } = transform(Math.round(second * SAMPLE_RATE - window / 2), samples);
    return Float32Array.from(pitches, ({ from, until }) => {
      let loudest = 0;
      for (let bin = from; bin < until; bin++)
        loudest = Math.max(loudest, Math.hypot(real[bin] ?? 0, imaginary[bin] ?? 0));
      return loudest;
    });
  };
};
