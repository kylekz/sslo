import { describe, expect, it } from "vitest";
import { FRAME, FRAME_SIZE, noteWatcher } from "../game/first-note.ts";
import { encodeTouches, millisecondsAt, touchesFor } from "../game/touches.ts";

/** At 60 BPM, a beat of 256 ticks takes a second. */
const TEMPOS = [{ ticks: 2560, bpm: 60, beatsPerBar: 4 }];

describe("touches", () => {
  it("press and lift one finger for a tap", () => {
    const notes = [{ tick: 256, lane: 4, joints: [] }];
    expect(touchesFor({ notes, tempos: TEMPOS })).toEqual([
      { at: 1000, finger: 0, action: "press", lane: 4 },
      { at: 1045, finger: 0, action: "lift", lane: 4 },
    ]);
  });

  it("slide along a hold, and stay down where it does not move", () => {
    const joints = [
      { tick: 384, lane: 0 },
      { tick: 512, lane: 12 },
    ];
    const touches = touchesFor({ notes: [{ tick: 256, lane: 0, joints }], tempos: TEMPOS });
    const moves = touches.filter(({ action }) => action === "move");
    expect(moves.every(({ at }) => at > 1500 && at <= 2000)).toBe(true);
    expect(moves.at(-1)).toEqual({ at: 2000, finger: 0, action: "move", lane: 12 });
    expect(touches.at(-1)).toEqual({ at: 2015, finger: 0, action: "lift", lane: 12 });
  });

  it("use another finger while one is busy, and the same one again later", () => {
    const notes = [
      { tick: 0, lane: 0, joints: [{ tick: 256, lane: 0 }] },
      { tick: 128, lane: 12, joints: [] },
      { tick: 512, lane: 12, joints: [] },
    ];
    const presses = touchesFor({ notes, tempos: TEMPOS }).filter(
      ({ action }) => action === "press",
    );
    expect(presses.map(({ finger }) => finger)).toEqual([0, 1, 0]);
  });

  it("follow a song that changes its speed", () => {
    const tempos = [
      { ticks: 256, bpm: 60, beatsPerBar: 4 },
      { ticks: 512, bpm: 120, beatsPerBar: 4 },
    ];
    expect([128, 256, 512].map((tick) => millisecondsAt(tempos, tick))).toEqual([500, 1000, 1500]);
  });

  it("become events of the touch screen, which ends each report with an empty one", () => {
    const report = encodeTouches([{ at: 0, finger: 2, action: "lift", lane: 0 }]);
    const view = new DataView(report.buffer);
    const events = Array.from({ length: report.length / 24 }, (_, index) =>
      [16, 18, 20].map((at) =>
        at === 20 ? view.getInt32(index * 24 + at, true) : view.getUint16(index * 24 + at, true),
      ),
    );
    expect(events).toEqual([
      [3, 0x2f, 2],
      [3, 0x3a, 0],
      [3, 0x39, -1],
      [0, 0, 0],
    ]);
  });
});

describe("the first note", () => {
  /** A dark picture with something bright on the lane in the middle, which goes straight down. */
  const draw = (y: number, background = 0): Uint8Array => {
    const frame = new Uint8Array(FRAME_SIZE).fill(background);
    for (let row = Math.round(y) - 3; row <= Math.round(y) + 3; row++)
      frame.fill(255, (row * FRAME.width + 195) * 3, (row * FRAME.width + 206) * 3);
    return frame;
  };

  /** Where a note of Fragile Eyes was in the game, every 50 milliseconds, and when it reached its ring. */
  const FALL = [
    48, 53, 58.5, 62, 66, 70.5, 74, 77.5, 81.5, 89.5, 93, 98, 103.5, 109.5, 116, 123, 131.5,
  ];
  const REACHES_RING = 965;

  it("is recognised by how it falls, before it arrives", () => {
    const watch = noteWatcher(6);
    const [found = 0] = FALL.flatMap((y, index) => watch(draw(y), index * 50) ?? []);
    expect(Math.abs(found - REACHES_RING)).toBeLessThan(15);
  });

  it("is not a light that glides over a loading screen", () => {
    const watch = noteWatcher(6);
    const found = FALL.map((y, index) => watch(draw(y, 200), index * 50));
    expect(found.every((arrival) => arrival === undefined)).toBe(true);
  });

  it("is not a light that stays or blinks", () => {
    const watch = noteWatcher(6);
    const found = Array.from({ length: 60 }, (_, index) =>
      watch(draw(index % 2 === 0 ? 60 : 118), index * 16),
    );
    expect(found.every((arrival) => arrival === undefined)).toBe(true);
  });
});
