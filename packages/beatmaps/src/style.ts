/** What the original charts have in common, counted by learn.ts and used by generate.ts. */
import { type Chart, endOf, type Level, type Note, type Point } from "./chart.ts";
import { TICKS_PER_SLOT } from "./features.ts";

/** A joint of a hold, seen from the note it belongs to. */
export type Gesture = ReadonlyArray<readonly [ticks: number, lanes: number]>;

/** Things that happen, with how often. */
export type Counted<A> = ReadonlyArray<readonly [value: A, times: number]>;

export interface Style {
  /** Which lane follows on the last one or two, by the time between them. */
  readonly lanes: Readonly<Record<string, Counted<number>>>;
  /** What a note looks like, by the time until the next one. An empty gesture is a tap. */
  readonly gestures: Readonly<Record<string, Counted<Gesture>>>;
  /** Two notes at once, by the lanes of the note before. */
  readonly chords: Counted<readonly [left: number, right: number]>;
}

/** Longer gaps than this are all the same to a player. */
const LONGEST_GAP = 8;

export const slotsBetween = (from: number, to: number): number =>
  Math.min(LONGEST_GAP, Math.max(1, Math.round((to - from) / TICKS_PER_SLOT)));

/** Quick, normal and slow moves of the hands. */
const paceOf = (gap: number): number => (gap <= 1 ? 1 : gap <= 2 ? 2 : gap <= 4 ? 3 : 4);

export const laneKey = (gap: number, last: number, beforeLast?: number): string =>
  [paceOf(gap), last, ...(beforeLast === undefined ? [] : [beforeLast])].join();

/** Rare things are mistakes or jokes, and would only make the file larger. */
const RARE = 3;

const tally = <A>(entries: Iterable<readonly [key: string, value: A]>) => {
  const all = new Map<string, Map<string, { value: A; times: number }>>();
  for (const [key, value] of entries) {
    const counts = all.get(key) ?? new Map<string, { value: A; times: number }>();
    all.set(key, counts);
    const id = JSON.stringify(value);
    counts.set(id, { value, times: (counts.get(id)?.times ?? 0) + 1 });
  }
  return new Map(
    Array.from(all, ([key, counts]) => [
      key,
      Array.from(counts.values())
        .filter(({ times }) => times >= RARE)
        .sort((one, other) => other.times - one.times)
        .map(({ value, times }) => [value, times] as const),
    ]),
  );
};

/** The first notes of each moment, without the second ones of chords. */
const leadNotes = (notes: ReadonlyArray<Note>): ReadonlyArray<Note> =>
  notes.filter(({ tick }, index) => tick !== notes[index - 1]?.tick);

const gestureOf = ({ tick, lane, joints }: Note): Gesture =>
  joints.map((joint) => [Math.round((joint.tick - tick) / 8) * 8, joint.lane - lane] as const);

/** Whether the hand is free again before the next note, which is all the generator can do. */
const endsBefore = (note: Note, next: Point | undefined): boolean =>
  next === undefined || note.joints.length === 0 || endOf(note) < next.tick;

/** The lanes of the game run from 0 to 12 on every level. */
const LAST_LANE = 12;

/** Swaps left and right. */
const mirror = (chart: Chart): Chart => {
  const flip = <A extends Point>(point: A): A => ({ ...point, lane: LAST_LANE - point.lane });
  return {
    ...chart,
    notes: chart.notes.map((note) => ({ ...flip(note), joints: note.joints.map(flip) })),
  };
};

export const learnStyle = (originals: ReadonlyArray<Chart>): Style => {
  // Files list the left one of two notes first. With mirrored charts, neither side is preferred
  const charts = [...originals, ...originals.map(mirror)];
  const lines = charts.map(({ notes }) => leadNotes(notes));
  const lanes = tally(
    lines.flatMap((line) =>
      line.flatMap(({ tick, lane }, index) => {
        const last = line[index - 1];
        const beforeLast = line[index - 2];
        if (last === undefined) return [];
        const gap = slotsBetween(last.tick, tick);
        const from = last.joints.at(-1)?.lane ?? last.lane;
        return [
          [laneKey(gap, from), lane] as const,
          ...(beforeLast === undefined
            ? []
            : [[laneKey(gap, from, beforeLast.lane), lane] as const]),
        ];
      }),
    ),
  );
  const gestures = tally(
    lines.flatMap((line) =>
      line
        .filter((note, index) => endsBefore(note, line[index + 1]))
        .map((note) => {
          const next = line[line.indexOf(note) + 1]?.tick ?? note.tick + 1_024;
          return [`${slotsBetween(note.tick, next)}`, gestureOf(note)] as const;
        }),
    ),
  );
  const chords = tally(
    charts.flatMap(({ notes }) =>
      notes.flatMap(({ tick, lane }, index) => {
        const other = notes[index + 1];
        if (other?.tick !== tick || other.lane === lane) return [];
        return [["", [Math.min(lane, other.lane), Math.max(lane, other.lane)] as const] as const];
      }),
    ),
  );
  return {
    lanes: Object.fromEntries(lanes),
    gestures: Object.fromEntries(gestures),
    chords: chords.get("") ?? [],
  };
};

export type Styles = Readonly<Record<Level, Style>>;
