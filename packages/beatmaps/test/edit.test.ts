import { expect, test } from "vitest";
import { BOARDS, type Note, PLACES } from "../src/chart.ts";
import {
  addJoint,
  addNote,
  drawNote,
  moveEnd,
  moveNote,
  record,
  redo,
  removeNote,
  replacePart,
  snap,
  startHistory,
  ticksTo,
  undo,
} from "../src/edit.ts";

const tap = (tick: number, lane: number): Note => ({ tick, lane, joints: [] });
const { lanes } = BOARDS.normal;

test("snaps to the grid", () => {
  expect(snap(130, PLACES.none)).toBe(128);
  expect(snap(161, PLACES.none)).toBe(192);
  expect(snap(160, PLACES.eighths)).toBe(170);
  expect(snap(250, PLACES.sixteenths)).toBe(256);
});

test("goes on to the next place, also when they are not evenly spread", () => {
  expect(ticksTo(1, 170, PLACES.eighths)).toBe(86);
  expect(ticksTo(-1, 256, PLACES.eighths)).toBe(-86);
  expect(ticksTo(3, 85, PLACES.eighths)).toBe(256);
  expect(ticksTo(1, 85, PLACES.sixteenths)).toBe(43);
  // A note between two places keeps its distance from them
  expect(ticksTo(1, 130, PLACES.none)).toBe(64);
});

test("adding keeps the order, and removing takes only one of two notes at once", () => {
  const first = tap(256, 4);
  const notes = addNote([first, tap(512, 0)], tap(256, 0));
  expect(notes).toEqual([tap(256, 0), tap(256, 4), tap(512, 0)]);
  expect(removeNote(notes, first)).toEqual([tap(256, 0), tap(512, 0)]);
});

test("draws taps, holds and slides, in both directions", () => {
  expect(drawNote({ tick: 256, lane: 2 }, { tick: 256, lane: 6 })).toEqual(tap(256, 2));
  const slide = { tick: 256, lane: 2, joints: [{ tick: 512, lane: 6 }] };
  expect(drawNote({ tick: 256, lane: 2 }, { tick: 512, lane: 6 })).toEqual(slide);
  expect(drawNote({ tick: 512, lane: 6 }, { tick: 256, lane: 2 })).toEqual(slide);
});

test("a slide keeps its form at the rim and at the start", () => {
  const slide = { tick: 64, lane: 2, joints: [{ tick: 128, lane: 6 }] };
  expect(moveNote(slide, 64, 1, lanes)).toEqual({
    tick: 128,
    lane: 4,
    joints: [{ tick: 192, lane: 8 }],
  });
  expect(moveNote(slide, -256, -5, lanes)).toEqual({
    tick: 0,
    lane: 0,
    joints: [{ tick: 64, lane: 4 }],
  });
  expect(moveNote(slide, 0, 9, lanes).joints).toEqual([{ tick: 128, lane: 12 }]);
});

test("the end of a note can be moved, removed and continued", () => {
  const hold = moveEnd(tap(256, 0), { tick: 512, lane: 0 });
  expect(hold.joints).toEqual([{ tick: 512, lane: 0 }]);
  const slide = addJoint(hold, { tick: 768, lane: 4 });
  expect(slide.joints).toHaveLength(2);
  expect(addJoint(slide, { tick: 768, lane: 0 })).toBe(slide);
  // Shorter than the joint in the middle
  expect(moveEnd(slide, { tick: 400, lane: 4 }).joints).toEqual([{ tick: 400, lane: 4 }]);
  expect(moveEnd(slide, { tick: 256, lane: 4 })).toEqual(tap(256, 0));
});

test("replaces only the notes of one part", () => {
  const notes = [tap(0, 0), tap(256, 0), tap(512, 0)];
  const others = [tap(0, 4), tap(300, 4), tap(512, 4)];
  expect(replacePart(notes, others, 256, 512)).toEqual([tap(0, 0), tap(300, 4), tap(512, 0)]);
});

test("undo and redo go through the versions", () => {
  const history = record(record(startHistory("a"), "b"), "c");
  expect(undo(history).present).toBe("b");
  expect(undo(undo(undo(history))).present).toBe("a");
  expect(redo(undo(history))).toEqual(history);
  expect(record(undo(history), "d").future).toEqual([]);
});
