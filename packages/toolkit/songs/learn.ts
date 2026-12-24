import {
  type Chart,
  countNotes,
  endOf,
  findFaults,
  fromSeq,
  type Level,
  LEVELS,
} from "@sslo/beatmaps/chart";
import { describeSlots, FEATURES, type Slots, TICKS_PER_SLOT } from "@sslo/beatmaps/features";
import { generateNotes, type Model, QUESTIONS } from "@sslo/beatmaps/generate";
import { train } from "@sslo/beatmaps/network";
import { decodeSeq, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";
import { learnStyle } from "@sslo/beatmaps/style";
/** Learns from the charts of the original game where notes go, and writes the model of packages/beatmaps. */
import { MODEL_FILE } from "./model-file.ts";
import { isFanMade, type Original, readOriginals } from "./originals.ts";
import { readSound } from "./read-sound.ts";

const HIDDEN = 32;
const EPOCHS = 6;
const OUTPUTS = QUESTIONS.length * LEVELS.length;
/** Notes further from a quarter of a beat than this are left out. */
const TOLERANCE = 10;
const HOLD_TICKS = 96;

interface Lesson {
  readonly code: number;
  /** The same for all versions of a song, such as [Verse 1] and [Verse 2]. */
  readonly title: string;
  readonly slots: Slots;
  readonly charts: Readonly<Record<Level, Chart>>;
  readonly answers: Float32Array;
}

const answersOf = (charts: Lesson["charts"], count: number): Float32Array => {
  const answers = new Float32Array(count * OUTPUTS);
  for (const [column, level] of LEVELS.entries()) {
    const notes = Map.groupBy(
      charts[level].notes.filter(
        ({ tick }) =>
          Math.abs(tick - Math.round(tick / TICKS_PER_SLOT) * TICKS_PER_SLOT) <= TOLERANCE,
      ),
      ({ tick }) => Math.round(tick / TICKS_PER_SLOT),
    );
    for (let slot = 0; slot < count; slot++) {
      const here = notes.get(slot);
      const first = slot * OUTPUTS + column;
      answers[first] = here === undefined ? 0 : 1;
      const hasHold = here?.some((note) => endOf(note) - note.tick >= HOLD_TICKS);
      answers[first + LEVELS.length] = here === undefined ? -1 : Number(hasHold);
      answers[first + 2 * LEVELS.length] = here === undefined ? -1 : Number(here.length > 1);
    }
  }
  return answers;
};

const readLesson = async ({
  code,
  title,
  audio,
  charts: files,
}: Original): Promise<Lesson | undefined> => {
  const read = async (file: string) => fromSeq(decodeSeq(await Bun.file(file).bytes()));
  const charts = {
    easy: await read(files.easy),
    normal: await read(files.normal),
    hard: await read(files.hard),
  };
  const [tempo, change] = charts.hard.tempos;
  if (tempo === undefined || change !== undefined || tempo.beatsPerBar !== 4) return undefined;
  const beats = Math.floor(tempo.ticks / TICKS_PER_BEAT);
  const slots = describeSlots(await readSound(audio), { bpm: tempo.bpm, offset: 0, beats });
  return { code, title, slots, charts, answers: answersOf(charts, slots.count) };
};

/** Listening to all songs takes a while, so several workers share them. */
const readLessons = async (songs: ReadonlyArray<Original>): Promise<ReadonlyArray<Lesson>> => {
  const waiting = [...songs];
  const work = async (): Promise<ReadonlyArray<Lesson>> => {
    const worker = new Worker(import.meta.url);
    const lessons: Array<Lesson> = [];
    for (let song = waiting.pop(); song !== undefined; song = waiting.pop()) {
      const { promise, resolve, reject } = Promise.withResolvers<Lesson | undefined>();
      worker.onmessage = ({ data }: MessageEvent<Lesson | undefined>) => resolve(data);
      worker.onerror = ({ message }) => reject(new Error(message));
      worker.postMessage(song);
      const lesson = await promise;
      if (lesson !== undefined) lessons.push(lesson);
    }
    worker.terminate();
    return lessons;
  };
  const workers = Math.ceil(navigator.hardwareConcurrency / 2);
  const lessons = (await Promise.all(Array.from({ length: workers }, work))).flat();
  // The same order every time, so that learning gives the same result
  return lessons.sort((one, other) => one.code - other.code);
};

const join32 = (parts: ReadonlyArray<Float32Array>): Float32Array => {
  const joined = new Float32Array(parts.reduce((sum, { length }) => sum + length, 0));
  let position = 0;
  for (const part of parts) {
    joined.set(part, position);
    position += part.length;
  }
  return joined;
};

const learn = (lessons: ReadonlyArray<Lesson>): Model => {
  const rows = join32(lessons.map(({ slots }) => slots.rows));
  const examples = {
    count: rows.length / FEATURES,
    rows,
    answers: join32(lessons.map(({ answers }) => answers)),
  };
  const styleOf = (level: Level) => learnStyle(lessons.map(({ charts }) => charts[level]));
  return {
    network: train({ inputs: FEATURES, hidden: HIDDEN, outputs: OUTPUTS }, examples, EPOCHS),
    styles: { easy: styleOf("easy"), normal: styleOf("normal"), hard: styleOf("hard") },
  };
};

const FOLDS = 6;

const mean = (values: ReadonlyArray<number>): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const check = (lessons: ReadonlyArray<Lesson>): void => {
  const titles = [...new Set(lessons.map(({ title }) => title))];
  const results = Array.from({ length: FOLDS }, (_, fold) => {
    const isTest = ({ title }: Lesson) => titles.indexOf(title) % FOLDS === fold;
    const model = learn(lessons.filter((lesson) => !isTest(lesson)));
    return lessons.filter(isTest).flatMap(({ slots, charts }) => {
      const generated = generateNotes(model, slots);
      return LEVELS.map((level) => {
        const placesOf = ({ notes }: Pick<Chart, "notes">) =>
          new Set(notes.map(({ tick }) => Math.round(tick / TICKS_PER_SLOT)));
        const chart = { ...charts[level], notes: generated[level] };
        const ours = placesOf(chart);
        const theirs = placesOf(charts[level]);
        return {
          level,
          shared: ours.intersection(theirs).size / ours.size,
          found: ours.intersection(theirs).size / theirs.size,
          notes: countNotes(chart.notes),
          original: countNotes(charts[level].notes),
          faults: findFaults(chart).length,
        };
      });
    });
  }).flat();
  for (const level of LEVELS) {
    const own = results.filter((result) => result.level === level);
    const share = (values: ReadonlyArray<number>) => `${Math.round(100 * mean(values))}%`;
    console.warn(
      `${level}: ${share(own.map(({ shared }) => shared))} of our notes are where the original has one,`,
      `${share(own.map(({ found }) => found))} of the original places are found,`,
      `${Math.round(mean(own.map(({ notes }) => notes)))} notes instead of`,
      `${Math.round(mean(own.map(({ original }) => original)))},`,
      `${own.reduce((sum, { faults }) => sum + faults, 0)} faults`,
    );
  }
};

declare const self: Worker;

if (!Bun.isMainThread)
  self.onmessage = async ({ data }: MessageEvent<Original>) => {
    self.postMessage(await readLesson(data));
  };

const readOriginalLessons = async () =>
  readLessons((await readOriginals()).filter((song) => !isFanMade(song)));

/** Learns from all songs, in a few seconds. */
export const learnFromOriginals = async (): Promise<void> => {
  const lessons = await readOriginalLessons();
  const { network, styles } = learn(lessons);
  // Three digits are plenty, and keep the file small
  const weights = Array.from(network.weights, (weight) => Number(weight.toFixed(3)));
  await Bun.write(MODEL_FILE, JSON.stringify({ network: { ...network, weights }, styles }));
  console.warn(`Learned from ${lessons.length} songs`);
};

/** Learns from some songs and compares its charts of the others with the original ones. */
export const tryModel = async (): Promise<void> => check(await readOriginalLessons());
