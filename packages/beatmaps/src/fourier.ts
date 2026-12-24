/** Splits a short piece of sound into its frequencies. The size is a power of two. */
export const makeFourier = (size: number) => {
  const reversed = Uint16Array.from({ length: size }, (_, index) => {
    let result = 0;
    for (let bit = 1; bit < size; bit *= 2) result = result * 2 + (index & bit ? 1 : 0);
    return result;
  });
  const turns = Float64Array.from({ length: size }, (_, index) =>
    Math.cos((2 * Math.PI * index) / size),
  );
  const hann = Float64Array.from(
    { length: size },
    (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size),
  );
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);

  /**
   * One transform has room for two sounds, which are mixed in the result. Its numbers are overwritten by the next call,
   * because there are thousands of calls for one song.
   */
  return (start: number, one: Float32Array, other?: Float32Array) => {
    for (let index = 0; index < size; index++) {
      const place = reversed[index] ?? 0;
      const weight = hann[index] ?? 0;
      real[place] = (one[start + index] ?? 0) * weight;
      imaginary[place] = (other?.[start + index] ?? 0) * weight;
    }
    for (let width = 2; width <= size; width *= 2) {
      const half = width / 2;
      const step = size / width;
      for (let first = 0; first < size; first += width) {
        for (let offset = 0; offset < half; offset++) {
          const cosine = turns[offset * step] ?? 0;
          // A quarter turn earlier the cosine is the sine
          const sine = -(turns[(offset * step + size * 0.75) % size] ?? 0);
          const low = first + offset;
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
    return { real, imaginary };
  };
};
