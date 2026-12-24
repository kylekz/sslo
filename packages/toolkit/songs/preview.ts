import { BOARDS, type Chart, countNotes } from "@sslo/beatmaps/chart";
/** Writes a page that plays the song and shows the notes on it, so that people can judge a chart without the game. */
import { join } from "node:path";

const TEMPLATE = join(import.meta.dirname, "preview.html");

export const writePreview = async (
  name: string,
  song: string,
  charts: ReadonlyArray<Chart>,
  target: string,
): Promise<void> => {
  // Every browser reads FLAC, and unlike with MP3 the notes stay exactly in time
  const ffmpeg = Bun.spawn(
    [
      "ffmpeg",
      "-v",
      "error",
      "-i",
      song,
      "-ac",
      "1",
      "-ar",
      "32000",
      "-sample_fmt",
      "s16",
      "-f",
      "flac",
      "-",
    ],
    { stdout: "pipe", stderr: "inherit" },
  );
  const audio = Buffer.from(await new Response(ffmpeg.stdout).arrayBuffer()).toString("base64");
  const data = {
    name,
    bpm: charts[0]?.tempos[0]?.bpm,
    audio,
    charts: charts.map(({ level, notes }) => ({
      level,
      lanes: BOARDS[level].lanes,
      count: countNotes(notes),
      notes: notes.map(({ tick, lane, joints }) => [
        tick,
        lane,
        ...joints.map((joint) => [joint.tick, joint.lane]),
      ]),
    })),
  };
  const template = await Bun.file(TEMPLATE).text();
  await Bun.write(
    target,
    template.replace("/*DATA*/", () => JSON.stringify(data)),
  );
};
