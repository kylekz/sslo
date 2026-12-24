import { findBeats } from "@sslo/beatmaps/beats";
import { BOARDS, type Chart, countNotes, findFaults, LEVELS, toSeq } from "@sslo/beatmaps/chart";
import { describeSlots } from "@sslo/beatmaps/features";
import { generateNotes, type Model } from "@sslo/beatmaps/generate";
import { choosePart, findHighlight, secondsOf } from "@sslo/beatmaps/part";
import { encodeSeq, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";
/**
 * Makes everything the game needs to play a song, from the full song as a file.
 *
 * bun make.ts <song.flac> <name> [--bpm 90] [--beats 1] [--skip 8] [--bars 32] [--amount 1.2]
 *
 * --bpm     the speed, if it was not found correctly
 * --beats   moves the start of the bars by some beats, which can be parts of one
 * --skip    how many bars to leave out at the start, such as a long intro
 * --bars    how much of the song to use
 * --amount  more or fewer notes than an original chart would have
 *
 * Writes content/songs/<name>/, which git ignores.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { cutSong } from "./cut.ts";
import { MODEL_FILE } from "./model-file.ts";
import { writePreview } from "./preview.ts";
import { readSound } from "./read-sound.ts";

const BEATS_PER_BAR = 4;
/** Original charts end in the middle or at the end of a bar, and a little after the audio. */
const HALF_BAR = (TICKS_PER_BEAT * BEATS_PER_BAR) / 2;
const AFTER_AUDIO = 0.6;

const SEQ_ENDINGS = { easy: "4", normal: "7", hard: "13" } as const;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    bpm: { type: "string" },
    beats: { type: "string", default: "0" },
    skip: { type: "string", default: "0" },
    bars: { type: "string" },
    amount: { type: "string", default: "1" },
  },
});
const [source, name] = positionals;
if (source === undefined || name === undefined || !/^[a-z0-9_]+$/.test(name))
  throw new Error("usage: make.ts <song.flac> <name in small letters>");

const numberFrom = (text: string | undefined): number | undefined =>
  text === undefined ? undefined : Number(text);

const folder = join(import.meta.dir, "../../../content/songs", name);
await mkdir(folder, { recursive: true });
const pathOf = (ending: string): string => join(folder, `${name}${ending}`);

const full = await readSound(source);
const found = findBeats(full, numberFrom(values.bpm));
const { bpm } = found;
const beats = { bpm, offset: found.offset + (Number(values.beats) * 60) / bpm };
const part = choosePart(full, beats, {
  skipped: Number(values.skip),
  bars: numberFrom(values.bars),
});
const targets = { song: pathOf(".ogg"), preview: pathOf("_preview.ogg") };
await cutSong(source, part, findHighlight(full, part), targets);

const ticksPerSecond = (bpm / 60) * TICKS_PER_BEAT;
const seconds = secondsOf(part) + AFTER_AUDIO;
const ticks = Math.ceil((seconds * ticksPerSecond) / HALF_BAR) * HALF_BAR + 1;
const slots = describeSlots(await readSound(targets.song), {
  bpm,
  offset: 0,
  beats: Math.floor(ticks / TICKS_PER_BEAT),
});
const model: Model = await Bun.file(MODEL_FILE).json();
const notes = generateNotes(model, slots, { amount: Number(values.amount) });

const charts = LEVELS.map((level): Chart => ({
  level,
  tempos: [{ ticks, bpm, beatsPerBar: BEATS_PER_BAR }],
  audioName: `${name}.ogg`,
  notes: notes[level],
}));
for (const chart of charts) {
  const faults = findFaults(chart);
  if (faults.length > 0)
    throw new Error(
      `${chart.level}: ${faults.map(({ tick, problem }) => `${problem} at tick ${tick}`).join("\n")}`,
    );
  await Bun.write(pathOf(`_${SEQ_ENDINGS[chart.level]}.seq`), encodeSeq(toSeq(chart)));
}
await writePreview(name, targets.song, charts, pathOf(".html"));

const report = {
  source,
  bpm,
  // Seconds in the original, to look up in the lyrics which part it is
  start: Number(part.start.toFixed(3)),
  end: Number((part.start + part.bars * part.barSeconds).toFixed(3)),
  bars: part.bars,
  seconds: Number((ticks / ticksPerSecond).toFixed(1)),
  notes: Object.fromEntries(charts.map(({ level, notes: own }) => [level, countNotes(own)])),
  lanes: Object.fromEntries(charts.map(({ level }) => [level, BOARDS[level].lanes.length])),
};
await Bun.write(pathOf(".json"), JSON.stringify(report, undefined, 2));
console.warn(report);
