/** Charts as people think of them: taps and holds on lanes. Turns them into the events of a .seq file and back. */
import { nearestPlace, type Places, type Seq, type SeqEvent, type Tempo, tickOf } from "./seq.ts";

export const LEVELS = ["easy", "normal", "hard"] as const;
export type Level = (typeof LEVELS)[number];

/** Lanes are places on a board of 13, so all levels share the same numbers. */
export const BOARDS = {
  easy: { type: 104, lanes: [0, 4, 8, 12] },
  normal: { type: 107, lanes: [0, 2, 4, 6, 8, 10, 12] },
  hard: { type: 113, lanes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
} as const satisfies Record<Level, { type: number; lanes: ReadonlyArray<number> }>;

/** Which off-beats come late, as in a shuffle. */
export const SWINGS = ["none", "eighths", "sixteenths"] as const;
export type Swing = (typeof SWINGS)[number];

/** Where notes go in a beat. The original studio did the same, and 95% of its notes are on quarters of a beat. */
export const PLACES = {
  none: [0, 64, 128, 192],
  /** As in "365" and "Valentine Girl". */
  eighths: [0, 85, 170],
  /** As in "favOriTe", "WoW" and "D-1". */
  sixteenths: [0, 85, 128, 213],
} as const satisfies Record<Swing, Places>;

export interface Point {
  readonly tick: number;
  readonly lane: number;
}

/** A tap has no joints. A hold has one for each place the finger moves to, and the last one is its end. */
export interface Note extends Point {
  readonly joints: ReadonlyArray<Point>;
}

export interface Chart {
  readonly level: Level;
  readonly tempos: ReadonlyArray<Tempo>;
  readonly audioName: string;
  readonly notes: ReadonlyArray<Note>;
}

/** The game starts the music at this event. */
const MUSIC: SeqEvent = { tick: 0, channel: 31, object: 1, property: 0 };
/** The original editor's mark for the end of the song. The game ignores it. */
const END_CHANNEL = 13;

const HOLD_GROUPS = [
  { start: 11, joint: 12 },
  { start: 21, joint: 22 },
] as const;

export const endOf = ({ tick, joints }: Note): number => joints.at(-1)?.tick ?? tick;

/** Notes this close to a place are meant to be there. */
const NEAR = 8;

/** Which off-beats of a chart come late: the ones that leave the fewest notes between the places. */
export const swingOf = (notes: ReadonlyArray<Note>): Swing => {
  const strays = (places: Places) =>
    notes.filter(({ tick }) => Math.abs(tick - tickOf(nearestPlace(tick, places), places)) > NEAR)
      .length;
  return SWINGS.reduce((one, other) => (strays(PLACES[other]) < strays(PLACES[one]) ? other : one));
};

export const lengthOf = (tempos: ReadonlyArray<Tempo>): number =>
  tempos.reduce((sum, { ticks }) => sum + ticks, 0);

/** Every tap, start of a hold and joint counts, which is what the game divides misses by. */
export const countNotes = (notes: ReadonlyArray<Note>): number =>
  notes.reduce((sum, { joints }) => sum + 1 + joints.length, 0);

export const toSeq = ({ level, tempos, audioName, notes }: Chart): Seq => {
  /** When the last hold of each group ends. */
  const busyUntil = [-1, -1];
  const events = notes
    .toSorted((one, other) => one.tick - other.tick)
    .flatMap((note): ReadonlyArray<SeqEvent> => {
      const { tick, lane, joints } = note;
      if (joints.length === 0) return [{ tick, channel: lane, object: 0, property: 0 }];
      const free = busyUntil.findIndex((end) => end < tick);
      const group = HOLD_GROUPS[free];
      if (group === undefined) throw new Error(`three holds at once at tick ${tick}`);
      busyUntil[free] = endOf(note);
      return [
        { tick, channel: lane, object: 0, property: group.start },
        ...joints.map((joint) => ({
          tick: joint.tick,
          channel: joint.lane,
          object: 0,
          property: group.joint,
        })),
      ];
    })
    // The end of a hold comes before a new note on the same tick
    .toSorted((one, other) => one.tick - other.tick || other.property - one.property);
  const end = { tick: lengthOf(tempos) - 1, channel: END_CHANNEL, object: 0, property: 0 };
  return { type: BOARDS[level].type, tempos, audioName, events: [MUSIC, ...events, end] };
};

export const fromSeq = ({ type, tempos, audioName, events }: Seq): Chart => {
  const level = LEVELS.find((name) => BOARDS[name].type === type) ?? "easy";
  const lanes = new Set<number>(BOARDS[level].lanes);
  const notes: Array<{ tick: number; lane: number; joints: Array<Point> }> = [];
  const open = new Map<number, Array<Point>>();
  for (const { tick, channel: lane, property } of events) {
    if (!lanes.has(lane)) continue;
    const group = Math.floor(property / 10);
    if (property > 0 && property % 10 !== 1) {
      open.get(group)?.push({ tick, lane });
      continue;
    }
    const note = { tick, lane, joints: [] };
    notes.push(note);
    if (property > 0) open.set(group, note.joints);
  }
  return { level, tempos, audioName, notes };
};

/** Fewer ticks than this can merge when the game applies the player's sync setting. */
export const SMALLEST_GAP = 8;

export interface Fault {
  readonly tick: number;
  readonly problem: string;
}

/** What would break in the game, or be impossible to play. */
export const findFaults = ({ level, tempos, notes }: Chart): ReadonlyArray<Fault> => {
  const lanes = new Set<number>(BOARDS[level].lanes);
  const end = lengthOf(tempos);
  const faults: Array<Fault> = [];
  /** Notes that began earlier and may still need a finger. */
  let earlier: ReadonlyArray<Note> = [];
  let latest = 0;
  for (const note of notes) {
    const { tick } = note;
    const points = [note, ...note.joints];
    const complain = (problem: string) => faults.push({ tick, problem });
    if (points.some(({ lane }) => !lanes.has(lane))) complain(`not a lane of ${level}`);
    if (points.some((point) => point.tick < 0 || point.tick >= end - 1))
      complain("outside the song");
    if (points.some((point, index) => point.tick <= (points[index - 1]?.tick ?? -1)))
      complain("the joints are not in order");
    if (tick < latest) complain("the notes are not in order");
    earlier = earlier.filter((other) => endOf(other) + SMALLEST_GAP > tick);
    if (earlier.length > 1) complain("needs three fingers");
    if (earlier.some((other) => other.tick === tick && other.lane === note.lane))
      complain("two notes in one place");
    earlier = [...earlier, note];
    latest = Math.max(latest, tick);
  }
  return faults;
};
