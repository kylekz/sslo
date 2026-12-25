/** Checks whether the notes of a song fit its music, and whether its bars begin on the right beat. */
import type { Sound } from "@sslo/beatmaps/audio";
import { findSwing } from "@sslo/beatmaps/beats";
import { type Chart, fromSeq, type Level, LEVELS, type Swing, swingOf } from "@sslo/beatmaps/chart";
import { findFirstBeat, type FirstBeat } from "@sslo/beatmaps/first-beat";
import { type Fit, makeFitCheck } from "@sslo/beatmaps/fit";
import { decodeSeq } from "@sslo/beatmaps/seq";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { beatmapsOf, musicOf, OUR_SONGS } from "./folders.ts";
import { isFanMade, readOriginals } from "./originals.ts";
import { readSound } from "./read-sound.ts";
import { shareWork } from "./workers.ts";

/** Nine of ten original songs fit better than this. `sslo song fit --originals` measures it. */
const USUAL = { easy: 0.74, normal: 0.74, hard: 0.8 } satisfies Record<Level, number>;
/** Original songs are up to this far off, in milliseconds. */
const LONGEST_DELAY = 30;
/** With a smaller lead, another beat can be the right one. No original song was wrong with a larger one. */
const SURE = 0.4;

export interface Checkup {
  readonly fits: Readonly<Record<Level, Fit>>;
  readonly firstBeat: FirstBeat;
  /** How the music swings, if the notes do not. */
  readonly missingSwing: Swing;
}

export const checkSong = (sound: Sound, charts: Readonly<Record<Level, Chart>>): Checkup => {
  const check = makeFitCheck(sound);
  const bpm = charts.hard.tempos[0]?.bpm;
  if (bpm === undefined) throw new Error("the beatmap has no tempo");
  return {
    fits: { easy: check(charts.easy), normal: check(charts.normal), hard: check(charts.hard) },
    firstBeat: findFirstBeat(sound, { bpm, offset: 0 }),
    missingSwing: swingOf(charts.hard.notes) === "none" ? findSwing(sound, bpm) : "none",
  };
};

/** How many beats later the bars should begin, or 0 if they are right or it is not clear. */
export const beatsToMove = ({ firstBeat: { move, lead } }: Checkup): number =>
  lead < SURE ? 0 : move;

export const describeCheckup = (checkup: Checkup): ReadonlyArray<string> => {
  const { fits, missingSwing } = checkup;
  const move = beatsToMove(checkup);
  return [
    `Fit: ${LEVELS.map((level) => `${level} ${fits[level].score.toFixed(2)}`).join(", ")}`,
    ...LEVELS.filter((level) => fits[level].score < USUAL[level]).map((level) => {
      const { from, until } = fits[level].weakest;
      return `  ${level} fits worse than nine of ten original songs, least from ${from.toFixed(0)} to ${until.toFixed(0)} seconds`;
    }),
    ...LEVELS.filter((level) => Math.abs(fits[level].delay) > LONGEST_DELAY).map(
      (level) => `  ${level}: the music is ${fits[level].delay} ms later than the notes`,
    ),
    ...(move === 0
      ? []
      : [`  The bars probably begin ${move} ${move === 1 ? "beat" : "beats"} later`]),
    ...(missingSwing === "none"
      ? []
      : [`  The ${missingSwing} of the music come late, and the notes do not`]),
  ];
};

interface Files {
  readonly audio: string;
  readonly charts: Readonly<Record<Level, string>>;
}

const checkFiles = async ({ audio, charts: files }: Files): Promise<Checkup | undefined> => {
  const read = async (file: string) => fromSeq(decodeSeq(await Bun.file(file).bytes()));
  const charts = {
    easy: await read(files.easy),
    normal: await read(files.normal),
    hard: await read(files.hard),
  };
  // Four original songs change their tempo or do not count to four
  const [tempo, change] = charts.hard.tempos;
  if (change !== undefined || tempo?.beatsPerBar !== 4) return undefined;
  return checkSong(await readSound(audio), charts);
};

declare const self: Worker;

if (!Bun.isMainThread)
  self.onmessage = async ({ data }: MessageEvent<Files>) => {
    self.postMessage(await checkFiles(data));
  };

const checkAll = (songs: ReadonlyArray<Files>) =>
  shareWork<Files, Checkup | undefined>(import.meta.url, songs);

/** Checks some of our songs, or all of them. */
export const checkOurs = async (chosen: ReadonlyArray<string>): Promise<string> => {
  const names = chosen.length > 0 ? chosen : (await readdir(OUR_SONGS)).toSorted();
  const songs = names.map((name) => ({
    audio: join(musicOf(name), `${name}.ogg`),
    charts: {
      easy: join(beatmapsOf(name), "easy.seq"),
      normal: join(beatmapsOf(name), "normal.seq"),
      hard: join(beatmapsOf(name), "hard.seq"),
    },
  }));
  for (const [index, { audio }] of songs.entries())
    if (!(await Bun.file(audio).exists()))
      throw new Error(
        `There is no music for ${names[index]}. Cut your copy of it with sslo song cut`,
      );
  const checkups = await checkAll(songs);
  return names
    .flatMap((name, index) => {
      const checkup = checkups[index];
      return checkup === undefined
        ? []
        : [name, ...describeCheckup(checkup).map((line) => `  ${line}`)];
    })
    .join("\n");
};

/** Measures the original songs, which the limits above come from. */
export const checkOriginals = async (): Promise<string> => {
  const songs = (await readOriginals()).filter((song) => !isFanMade(song));
  const checkups = (await checkAll(songs)).filter((checkup) => checkup !== undefined);
  const wrong = checkups.filter(({ firstBeat }) => firstBeat.move !== 0);
  const swingless = checkups.filter(({ missingSwing }) => missingSwing !== "none").length;
  return [
    ...LEVELS.map((level) => {
      const scores = checkups
        .map(({ fits }) => fits[level].score)
        .sort((one, other) => one - other);
      const at = (share: number) => (scores[Math.floor(share * scores.length)] ?? 0).toFixed(2);
      return `${level}: half of the songs fit better than ${at(0.5)}, and nine of ten better than ${at(0.1)}`;
    }),
    `The first beat is right in ${checkups.length - wrong.length} of ${checkups.length} songs.`,
    `Wrong answers have a lead of up to ${Math.max(0, ...wrong.map(({ firstBeat }) => firstBeat.lead)).toFixed(2)}`,
    `${swingless} swung songs have notes that do not swing.`,
  ].join("\n");
};
