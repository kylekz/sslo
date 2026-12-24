/** Turns a beatmap into touches, and touches into what the touch screen of the emulator reports. */
import type { Chart, Note } from "@sslo/beatmaps/chart";
import { type Tempo, TICKS_PER_BEAT } from "@sslo/beatmaps/seq";

/** How long a finger stays down for a tap, and after the end of a hold, in milliseconds. */
const TAP = 45;
const AFTER_HOLD = 15;
/** The game sees one long touch if a finger comes back sooner than this. */
const PAUSE = 12;
/** How often a sliding finger moves. */
const STEP = 12;
const FINGERS = 10;

/** What one finger does, in milliseconds since the start of the song. A sliding finger is between two lanes. */
export interface Touch {
  readonly at: number;
  readonly finger: number;
  readonly action: "press" | "move" | "lift";
  readonly lane: number;
}

export const millisecondsAt = (tempos: ReadonlyArray<Tempo>, tick: number): number => {
  let rest = tick;
  let time = 0;
  for (const { ticks, bpm } of tempos) {
    const here = Math.min(rest, ticks);
    time += (here / TICKS_PER_BEAT / bpm) * 60_000;
    rest -= here;
  }
  return time;
};

/** Lifts come first, so that a finger is free again for a note at the same moment. */
const ORDER = { lift: 0, press: 1, move: 2 } satisfies Record<Touch["action"], number>;

export const touchesFor = ({
  notes,
  tempos,
}: Pick<Chart, "notes" | "tempos">): ReadonlyArray<Touch> => {
  const freeFrom = Array.from({ length: FINGERS }, () => Number.NEGATIVE_INFINITY);

  const play = ({ tick, lane, joints }: Note): ReadonlyArray<Touch> => {
    const at = millisecondsAt(tempos, tick);
    const finger = freeFrom.findIndex((time) => time <= at);
    if (finger < 0) throw new Error(`more than ${FINGERS} fingers are needed at tick ${tick}`);
    const touches: Array<Touch> = [{ at, finger, action: "press", lane }];
    let last = { at, lane };
    for (const joint of joints) {
      const next = { at: millisecondsAt(tempos, joint.tick), lane: joint.lane };
      const steps = next.lane === last.lane ? 0 : Math.ceil((next.at - last.at) / STEP);
      for (let step = 1; step <= steps; step++)
        touches.push({
          at: last.at + ((next.at - last.at) * step) / steps,
          finger,
          action: "move",
          lane: last.lane + ((next.lane - last.lane) * step) / steps,
        });
      last = next;
    }
    const end = last.at + (joints.length === 0 ? TAP : AFTER_HOLD);
    freeFrom[finger] = end + PAUSE;
    return [...touches, { at: end, finger, action: "lift", lane: last.lane }];
  };

  return notes
    .toSorted((one, other) => one.tick - other.tick || one.lane - other.lane)
    .flatMap(play)
    .toSorted((one, other) => one.at - other.at || ORDER[one.action] - ORDER[other.action]);
};

/** The screen in landscape, as the game is played. */
export const SCREEN = { width: 2400, height: 1080 };

/** Where the rings are that the notes fall into, from the middle of the first lane to that of the last. */
export const RINGS = { left: 564, right: 1836, y: 946 };

/** The emulator reports every position in this range, whatever the size of the screen is. */
const RAW_LIMIT = 32_767;

const PRESSURE = 512;

/** From linux/input-event-codes.h */
const SYNC = 0;
const ABSOLUTE = 3;
const SLOT = 0x2f;
const POSITION_X = 0x35;
const POSITION_Y = 0x36;
const TRACKING_ID = 0x39;
const FORCE = 0x3a;
/** Tells Android that the finger left the screen. */
const NOBODY = -1;

/** A time of two times 64 bits, which Android fills in itself, then the type, the code and the value. */
const EVENT_SIZE = 24;

/** What the touch screen reports for touches that happen at the same moment. */
export const encodeTouches = (touches: ReadonlyArray<Touch>): Uint8Array => {
  const events = touches.flatMap(({ finger, action, lane }) => {
    const slot = [ABSOLUTE, SLOT, finger] as const;
    if (action === "lift") return [slot, [ABSOLUTE, FORCE, 0], [ABSOLUTE, TRACKING_ID, NOBODY]];
    const x = RINGS.left + ((RINGS.right - RINGS.left) * lane) / 12;
    // The screen is in portrait, and the game turned by 90 degrees on it
    const position = [
      [ABSOLUTE, POSITION_X, Math.round((1 - RINGS.y / SCREEN.height) * RAW_LIMIT)],
      [ABSOLUTE, POSITION_Y, Math.round((x / SCREEN.width) * RAW_LIMIT)],
    ] as const;
    return action === "move"
      ? [slot, ...position]
      : [slot, [ABSOLUTE, TRACKING_ID, finger + 1], ...position, [ABSOLUTE, FORCE, PRESSURE]];
  });
  const report = [...events, [SYNC, SYNC, 0]];
  const view = new DataView(new ArrayBuffer(report.length * EVENT_SIZE));
  for (const [index, [type = 0, code = 0, value = 0]] of report.entries()) {
    const at = index * EVENT_SIZE;
    view.setUint16(at + 16, type, true);
    view.setUint16(at + 18, code, true);
    view.setInt32(at + 20, value, true);
  }
  return new Uint8Array(view.buffer);
};
