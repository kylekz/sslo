/** Makes everything the game needs to play a song, from the full song as a file. */
import { findBeats } from "@sslo/beatmaps/beats";
import {
  type Chart,
  countNotes,
  findFaults,
  type Level,
  LEVELS,
  type Swing,
  toSeq,
} from "@sslo/beatmaps/chart";
import { describeSlots } from "@sslo/beatmaps/features";
import { generateNotes, type Model } from "@sslo/beatmaps/generate";
import { choosePart, findHighlight, type Part, secondsOf } from "@sslo/beatmaps/part";
import { encodeSeq, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";
import { Schema } from "effect";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { cutSong } from "./cut.ts";
import { beatsToMove, checkSong, describeCheckup } from "./fit.ts";
import { beatmapsOf, musicOf } from "./folders.ts";
import { MODEL_FILE } from "./model-file.ts";
import { writePreview } from "./preview.ts";
import { readSound } from "./read-sound.ts";

const BEATS_PER_BAR = 4;
/** Original charts end in the middle or at the end of a bar, and a little after the audio. */
const HALF_BAR = (TICKS_PER_BEAT * BEATS_PER_BAR) / 2;
const AFTER_AUDIO = 0.6;

export interface SongOptions {
  /** The full song. */
  readonly source: string;
  readonly name: string;
  /** The speed, if it is not found correctly. */
  readonly bpm: number | undefined;
  /** Which off-beats come late, as in a shuffle. */
  readonly swing: Swing;
  /** Moves the start of the bars by some beats, which can be parts of one. */
  readonly beats: number;
  /** How many bars to leave out at the start. */
  readonly skip: number;
  /** How much of the song to use. */
  readonly bars: number | undefined;
  /** More or fewer notes than an original chart would have. */
  readonly amount: number;
}

/** Which part of the full song the beatmaps belong to, in seconds. */
const Description = Schema.Struct({
  bpm: Schema.Finite,
  start: Schema.Finite,
  pickup: Schema.Finite,
  bars: Schema.Int,
  fade: Schema.Finite,
});

const cut = async (name: string, source: string, part: Part, highlight: number) => {
  await mkdir(musicOf(name), { recursive: true });
  const targets = {
    song: join(musicOf(name), `${name}.ogg`),
    preview: join(musicOf(name), `${name}_preview.ogg`),
  };
  await cutSong(source, part, highlight, targets);
  return targets;
};

/** Cuts somebody's own copy of a song so that it fits the beatmaps in the repository. */
export const cutAgain = async (name: string, source: string): Promise<void> => {
  const file = Bun.file(join(beatmapsOf(name), "song.json"));
  if (!(await file.exists())) throw new Error(`There are no beatmaps in custom/songs/${name}`);
  const { bpm, ...where } = Schema.decodeUnknownSync(Schema.fromJsonString(Description))(
    await file.text(),
  );
  const part = { ...where, barSeconds: (60 / bpm) * BEATS_PER_BAR };
  const { song } = await cut(name, source, part, findHighlight(await readSound(source), part));
  console.warn(`Wrote ${song}`);
};

export const makeSong = async ({ source, name, ...options }: SongOptions): Promise<void> => {
  const full = await readSound(source);
  const found = findBeats(full, options);
  const { bpm } = found;
  const beats = { bpm, offset: found.offset + (options.beats * 60) / bpm };
  const part = choosePart(full, beats, { skipped: options.skip, bars: options.bars });
  const targets = await cut(name, source, part, findHighlight(full, part));

  const ticksPerSecond = (bpm / 60) * TICKS_PER_BEAT;
  const seconds = secondsOf(part) + AFTER_AUDIO;
  const ticks = Math.ceil((seconds * ticksPerSecond) / HALF_BAR) * HALF_BAR + 1;
  const sound = await readSound(targets.song);
  const slots = describeSlots(sound, {
    bpm,
    offset: 0,
    beats: Math.floor(ticks / TICKS_PER_BEAT),
    swing: options.swing,
  });
  const model: Model = await Bun.file(MODEL_FILE).json();
  const notes = generateNotes(model, slots, { amount: options.amount });

  const chartOf = (level: Level): Chart => ({
    level,
    tempos: [{ ticks, bpm, beatsPerBar: BEATS_PER_BAR }],
    audioName: `${name}.ogg`,
    notes: notes[level],
  });
  const charts = LEVELS.map(chartOf);
  for (const chart of charts) {
    const faults = findFaults(chart);
    if (faults.length > 0)
      throw new Error(
        `${chart.level}: ${faults.map(({ tick, problem }) => `${problem} at tick ${tick}`).join("\n")}`,
      );
    await Bun.write(join(beatmapsOf(name), `${chart.level}.seq`), encodeSeq(toSeq(chart)));
  }
  const page = join(musicOf(name), `${name}.html`);
  await writePreview(name, targets.song, charts, page);

  const { start, pickup, bars, fade, barSeconds } = part;
  await Bun.write(
    join(beatmapsOf(name), "song.json"),
    `${JSON.stringify({ bpm, start, pickup, bars, fade }, undefined, 2)}\n`,
  );
  console.warn({
    bpm,
    // Seconds in the original, to look up in the lyrics which part it is
    start: Number(start.toFixed(3)),
    end: Number((start + bars * barSeconds).toFixed(3)),
    bars,
    seconds: Number((ticks / ticksPerSecond).toFixed(1)),
    notes: Object.fromEntries(charts.map(({ level, notes: own }) => [level, countNotes(own)])),
  });
  const checkup = checkSong(sound, {
    easy: chartOf("easy"),
    normal: chartOf("normal"),
    hard: chartOf("hard"),
  });
  for (const line of describeCheckup(checkup)) console.warn(line);
  const move = beatsToMove(checkup);
  if (move !== 0) console.warn(`  Try it with --beats ${(options.beats + move) % BEATS_PER_BAR}`);
  if (checkup.missingSwing !== "none")
    console.warn(`  Try it with --swing ${checkup.missingSwing}`);
  console.warn(`Listen to it in ${page}`);
};
