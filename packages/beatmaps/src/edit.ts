/** Changes to the notes of a chart, for the editor. None of them touches the notes it gets. */
import { endOf, type Note, type Point } from "./chart.ts";
import { tickOf, TICKS_PER_BEAT } from "./seq.ts";

type Notes = ReadonlyArray<Note>;

const nearestPlace = (tick: number, perBeat: number): number =>
  Math.round((tick / TICKS_PER_BEAT) * perBeat);

/** The nearest tick on a grid with some places in each beat. */
export const snap = (tick: number, perBeat: number): number =>
  tickOf(nearestPlace(tick, perBeat), perBeat);

/** How many ticks it is from here to some places further on the grid. Thirds of a beat are not all the same length. */
export const ticksTo = (places: number, tick: number, perBeat: number): number => {
  const here = nearestPlace(tick, perBeat);
  return tickOf(here + places, perBeat) - tickOf(here, perBeat);
};

export const inOrder = (notes: Notes): Notes =>
  notes.toSorted((one, other) => one.tick - other.tick || one.lane - other.lane);

export const addNote = (notes: Notes, note: Note): Notes => inOrder([...notes, note]);

export const removeNote = (notes: Notes, note: Note): Notes =>
  notes.filter((other) => other !== note);

export const replaceNote = (notes: Notes, before: Note, after: Note): Notes =>
  addNote(removeNote(notes, before), after);

/** A note from where a finger goes down to where it goes up. Without a way in between it is a tap. */
export const drawNote = (from: Point, to: Point): Note => {
  const [start, end] = from.tick <= to.tick ? [from, to] : [to, from];
  return { ...start, joints: end.tick === start.tick ? [] : [end] };
};

/**
 * Moves a whole note by some ticks and lanes. `lanes` are the ones of the level, from left to right. A slide stops as
 * soon as one end of it reaches the rim, so that it keeps its form.
 */
export const moveNote = (
  note: Note,
  ticks: number,
  steps: number,
  lanes: ReadonlyArray<number>,
): Note => {
  const points = [note, ...note.joints];
  const places = points.map(({ lane }) => lanes.indexOf(lane));
  const most = lanes.length - 1 - Math.max(...places);
  const least = -Math.min(...places);
  const step = Math.min(most, Math.max(least, steps));
  const earliest = Math.max(ticks, -note.tick);
  const [first = note, ...joints] = points.map(({ tick, lane }) => ({
    tick: tick + earliest,
    lane: lanes[lanes.indexOf(lane) + step] ?? lane,
  }));
  return { ...first, joints };
};

/** Moves the end of a note. A tap becomes a hold, and a hold without length becomes a tap again. */
export const moveEnd = (note: Note, end: Point): Note => {
  const { tick, lane, joints } = note;
  const before = joints.slice(0, -1).filter((joint) => joint.tick < end.tick);
  return { tick, lane, joints: end.tick <= tick ? [] : [...before, end] };
};

/** Lets the finger go on from the end of a note to another place. */
export const addJoint = (note: Note, joint: Point): Note =>
  joint.tick <= endOf(note) ? note : { ...note, joints: [...note.joints, joint] };

/** Puts other notes into a part of the chart. A hold belongs to the part it starts in. */
export const replacePart = (notes: Notes, others: Notes, from: number, to: number): Notes => {
  const isInside = ({ tick }: Note) => tick >= from && tick < to;
  return inOrder([...notes.filter((note) => !isInside(note)), ...others.filter(isInside)]);
};

/** The versions of something, for undo and redo. */
export interface History<A> {
  readonly past: ReadonlyArray<A>;
  readonly present: A;
  readonly future: ReadonlyArray<A>;
}

const LONGEST_HISTORY = 200;

export const startHistory = <A>(present: A): History<A> => ({ past: [], present, future: [] });

export const record = <A>({ past, present }: History<A>, next: A): History<A> => ({
  past: [...past, present].slice(-LONGEST_HISTORY),
  present: next,
  future: [],
});

export const undo = <A>(history: History<A>): History<A> => {
  const { past, present, future } = history;
  const before = past.at(-1);
  return before === undefined
    ? history
    : { past: past.slice(0, -1), present: before, future: [present, ...future] };
};

export const redo = <A>(history: History<A>): History<A> => {
  const { past, present, future } = history;
  const [next, ...later] = future;
  return next === undefined ? history : { past: [...past, present], present: next, future: later };
};
