import { PEAKS_PER_SECOND } from "@/lib/song-player";
import { endOf, type Fault, type Note, type Point } from "@sslo/beatmaps/chart";
import { TICKS_PER_BEAT } from "@sslo/beatmaps/seq";

const BEATS_PER_BAR = 4;
/** The strip at the top with the numbers of the bars. A click on it jumps there. */
export const RULER = 20;

/** Where things are on the canvas. Time runs to the right, and the left lane of the game is at the top. */
export interface View {
  readonly lanes: ReadonlyArray<number>;
  readonly bpm: number;
  readonly pixelsPerBeat: number;
  /** How far the chart is scrolled. */
  readonly scrolled: number;
  readonly width: number;
  readonly height: number;
}

export const secondsAt = (tick: number, bpm: number): number => (tick / TICKS_PER_BEAT / bpm) * 60;
export const ticksAt = (seconds: number, bpm: number): number =>
  (seconds / 60) * bpm * TICKS_PER_BEAT;

const xOf = (tick: number, { pixelsPerBeat, scrolled }: View): number =>
  (tick / TICKS_PER_BEAT) * pixelsPerBeat - scrolled;

export const tickAt = (x: number, { pixelsPerBeat, scrolled }: View): number =>
  ((x + scrolled) / pixelsPerBeat) * TICKS_PER_BEAT;

const rowOf = ({ lanes, height }: View): number => (height - RULER) / lanes.length;

const yOf = (lane: number, view: View): number =>
  RULER + (view.lanes.indexOf(lane) + 0.5) * rowOf(view);

export const laneAt = (y: number, view: View): number => {
  const row = Math.floor((y - RULER) / rowOf(view));
  return view.lanes[Math.min(view.lanes.length - 1, Math.max(0, row))] ?? 0;
};

/** How close to a note a click still hits it. */
const REACH = 9;

/** The note at a place on the canvas, and whether it was hit at its end. Notes drawn on top come first. */
export const findNote = (
  notes: ReadonlyArray<Note>,
  x: number,
  y: number,
  view: View,
): { readonly note: Note; readonly isEnd: boolean } | undefined => {
  const isAt = ({ tick, lane }: Point) =>
    Math.abs(xOf(tick, view) - x) <= REACH && Math.abs(yOf(lane, view) - y) <= rowOf(view) / 2;
  const start = notes.findLast(isAt);
  if (start !== undefined) return { note: start, isEnd: false };
  const end = notes.findLast(({ joints }) => {
    const last = joints.at(-1);
    return last !== undefined && isAt(last);
  });
  return end && { note: end, isEnd: true };
};

export interface Scene {
  readonly notes: ReadonlyArray<Note>;
  readonly selected: Note | undefined;
  readonly faults: ReadonlyArray<Fault>;
  readonly peaks: Float32Array;
  /** How many thin lines there are in a beat. */
  readonly perBeat: number;
  /** Where the song is, in ticks. */
  readonly now: number;
}

interface Colours {
  readonly line: string;
  readonly text: string;
  readonly muted: string;
  readonly wave: string;
  readonly tap: string;
  readonly hold: string;
  readonly fault: string;
}

/** Blue and orange can be told apart by everyone, and stand out from the grey of the panel. */
export const COLOURS = {
  light: {
    line: "#e2e2e2",
    text: "#191919",
    muted: "#666666",
    wave: "#d4d4d4",
    tap: "#257de0",
    hold: "#f47230",
    fault: "#ec4647",
  },
  dark: {
    line: "#333333",
    text: "#efefef",
    muted: "#9c9c9c",
    wave: "#444444",
    tap: "#338ced",
    hold: "#e76624",
    fault: "#eb6263",
  },
} satisfies Record<"light" | "dark", Colours>;

const drawGrid = (pen: CanvasRenderingContext2D, scene: Scene, view: View, colours: Colours) => {
  const { width, height, pixelsPerBeat, scrolled, bpm } = view;
  pen.fillStyle = colours.wave;
  const middle = RULER + (height - RULER) / 2;
  const pixelsPerPeak = (pixelsPerBeat * bpm) / 60 / PEAKS_PER_SECOND;
  const firstPeak = Math.max(0, Math.floor(scrolled / pixelsPerPeak));
  for (let index = firstPeak; index * pixelsPerPeak - scrolled < width; index++) {
    const size = (scene.peaks[index] ?? 0) * (height - RULER) * 0.9;
    pen.fillRect(
      index * pixelsPerPeak - scrolled,
      middle - size / 2,
      Math.max(1, pixelsPerPeak),
      size,
    );
  }
  const ticksPerLine = TICKS_PER_BEAT / scene.perBeat;
  const first = Math.max(0, Math.floor(tickAt(0, view) / ticksPerLine));
  for (let index = first; xOf(index * ticksPerLine, view) < width; index++) {
    const beat = index / scene.perBeat;
    const isBar = beat % BEATS_PER_BAR === 0;
    const x = xOf(index * ticksPerLine, view);
    pen.fillStyle = Number.isInteger(beat) ? colours.muted : colours.line;
    pen.globalAlpha = isBar || !Number.isInteger(beat) ? 1 : 0.4;
    pen.fillRect(x, RULER, isBar ? 1.5 : 1, height);
    pen.globalAlpha = 1;
    if (isBar) pen.fillText(`${beat / BEATS_PER_BAR + 1}`, x + 3, RULER - 7);
  }
};

const drawNote = (
  pen: CanvasRenderingContext2D,
  note: Note,
  isSelected: boolean,
  view: View,
  colours: Colours,
) => {
  const size = Math.min(8, rowOf(view) * 0.42);
  pen.fillStyle = pen.strokeStyle = note.joints.length > 0 ? colours.hold : colours.tap;
  if (note.joints.length > 0) {
    pen.lineWidth = size;
    pen.lineCap = "round";
    pen.lineJoin = "round";
    pen.beginPath();
    for (const { tick, lane } of [note, ...note.joints])
      pen.lineTo(xOf(tick, view), yOf(lane, view));
    pen.stroke();
  }
  pen.beginPath();
  pen.arc(xOf(note.tick, view), yOf(note.lane, view), size, 0, 2 * Math.PI);
  pen.fill();
  if (isSelected) {
    pen.strokeStyle = colours.text;
    pen.lineWidth = 2;
    pen.stroke();
  }
};

export const drawScene = (
  canvas: HTMLCanvasElement,
  scene: Scene,
  view: View,
  colours: Colours,
) => {
  const pen = canvas.getContext("2d");
  if (pen === null) return;
  const scale = window.devicePixelRatio;
  const { width, height } = view;
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, width, height);
  pen.font = "11px system-ui, sans-serif";
  drawGrid(pen, scene, view, colours);
  pen.fillStyle = colours.fault;
  for (const { tick } of scene.faults) {
    pen.globalAlpha = 0.2;
    pen.fillRect(xOf(tick, view) - REACH, RULER, 2 * REACH, height);
    pen.globalAlpha = 1;
    pen.fillRect(xOf(tick, view) - REACH, 0, 2 * REACH, 3);
  }
  const [from, to] = [tickAt(-REACH, view), tickAt(width + REACH, view)];
  for (const note of scene.notes)
    if (endOf(note) >= from && note.tick <= to)
      drawNote(pen, note, note === scene.selected, view, colours);
  pen.fillStyle = colours.text;
  pen.fillRect(xOf(scene.now, view) - 1, 0, 2, height);
};
