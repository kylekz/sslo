import { SAMPLE_RATE, type Sound, toSound } from "@sslo/beatmaps/audio";

/** Reads any file that ffmpeg knows. */
export const readSound = async (file: string): Promise<Sound> => {
  const ffmpeg = Bun.spawn(
    ["ffmpeg", "-v", "error", "-i", file, "-ac", "2", "-ar", `${SAMPLE_RATE}`, "-f", "f32le", "-"],
    { stdout: "pipe", stderr: "inherit" },
  );
  const samples = new Float32Array(await new Response(ffmpeg.stdout).arrayBuffer());
  if ((await ffmpeg.exited) !== 0) throw new Error(`ffmpeg cannot read ${file}`);
  const speaker = (first: number) =>
    Float32Array.from(
      { length: samples.length / 2 },
      (_, index) => samples[2 * index + first] ?? 0,
    );
  return toSound(speaker(0), speaker(1));
};
