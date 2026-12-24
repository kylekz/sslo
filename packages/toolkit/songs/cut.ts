/** Cuts a song to the length of a game and saves it the way the original songs are: Ogg Vorbis, stereo, 44.1 kHz. */
import { type Part, PREVIEW_SECONDS, SILENT_BARS } from "@sslo/beatmaps/part";
import { unlink } from "node:fs/promises";

const run = async (command: ReadonlyArray<string>): Promise<string> => {
  const process = Bun.spawn([...command], { stdout: "ignore", stderr: "pipe" });
  const messages = await new Response(process.stderr).text();
  if ((await process.exited) !== 0) throw new Error(`${command[0]} failed:\n${messages}`);
  return messages;
};

/** The usual loudness of the original songs, in LUFS. */
const LOUDNESS = -7.3;

const measureLoudness = async (file: string, trim: string): Promise<number> => {
  const report = await run([
    "ffmpeg",
    "-nostats",
    "-i",
    file,
    "-map",
    "0:a",
    "-af",
    `${trim},ebur128`,
    "-f",
    "null",
    "-",
  ]);
  const [, loudness] = /Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(report) ?? [];
  if (loudness === undefined) throw new Error(`cannot measure ${file}`);
  return Number(loudness);
};

/**
 * Homebrew's ffmpeg cannot write good Vorbis files, but the converter that comes with libsndfile can. It would make
 * whole numbers louder, so it gets floating point ones.
 */
const save = async (
  file: string,
  filters: ReadonlyArray<string>,
  target: string,
): Promise<void> => {
  const wave = `${target}.wav`;
  await run([
    "ffmpeg",
    "-y",
    "-i",
    file,
    "-map",
    "0:a",
    "-af",
    filters.join(),
    "-ac",
    "2",
    "-c:a",
    "pcm_f32le",
    wave,
  ]);
  await run(["sndfile-convert", "-vorbis", wave, target]);
  await unlink(wave);
};

const RATE = 44_100;

export const cutSong = async (
  file: string,
  part: Part,
  highlight: number,
  targets: { readonly song: string; readonly preview: string },
): Promise<void> => {
  const from = Math.max(0, part.start - part.pickup);
  const seconds = part.start - from + part.bars * part.barSeconds + part.fade;
  const trim = `atrim=start=${from}:duration=${seconds},asetpts=PTS-STARTPTS`;
  const gain = LOUDNESS - (await measureLoudness(file, trim));
  const level = `volume=${gain}dB,aresample=${RATE},alimiter=limit=0.97:level=false:latency=true`;
  const silence = Math.round((SILENT_BARS * part.barSeconds + from - part.start) * RATE);
  await Promise.all([
    save(
      file,
      [
        trim,
        level,
        "afade=t=in:d=0.01",
        ...(part.fade > 0 ? [`afade=t=out:st=${seconds - part.fade}:d=${part.fade}`] : []),
        `adelay=${silence}S:all=true`,
      ],
      targets.song,
    ),
    save(
      file,
      [
        `atrim=start=${highlight}:duration=${PREVIEW_SECONDS},asetpts=PTS-STARTPTS`,
        level,
        "afade=t=in:d=0.5",
        `afade=t=out:st=${PREVIEW_SECONDS - 3}:d=3`,
      ],
      targets.preview,
    ),
  ]);
};
