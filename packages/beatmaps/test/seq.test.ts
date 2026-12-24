import { expect, test } from "vitest";
import { type Chart, countNotes, findFaults, fromSeq, type Note, toSeq } from "../src/chart.ts";
import { decodeSeq, encodeSeq, TICKS_PER_BEAT } from "../src/seq.ts";

const tap = (beat: number, lane: number): Note => ({
  tick: beat * TICKS_PER_BEAT,
  lane,
  joints: [],
});

const hold = (
  beat: number,
  lane: number,
  ...joints: ReadonlyArray<[beat: number, lane: number]>
) => ({
  ...tap(beat, lane),
  joints: joints.map(([end, to]) => ({ tick: end * TICKS_PER_BEAT, lane: to })),
});

const chart = (notes: ReadonlyArray<Note>, level: Chart["level"] = "hard"): Chart => ({
  level,
  tempos: [{ ticks: 40 * TICKS_PER_BEAT + 1, bpm: 150, beatsPerBar: 4 }],
  audioName: "artms_goddess.ogg",
  notes,
});

test("a chart is the same after writing and reading it", () => {
  const written = chart([
    tap(4, 0),
    hold(5, 2, [6, 6], [6.5, 2]),
    // Both hands hold at once, and the second one lets go last
    hold(8, 0, [10, 0]),
    hold(9, 12, [11, 8]),
    tap(12, 4),
    tap(12, 8),
  ]);
  expect(fromSeq(decodeSeq(encodeSeq(toSeq(written))))).toEqual(written);
  expect(countNotes(written.notes)).toBe(10);
});

test("the header is worked out like in the original files", () => {
  const bytes = encodeSeq(toSeq(chart([tap(4, 0)])));
  const view = new DataView(bytes.buffer);
  expect(view.getInt32(0, true)).toBe(102);
  // 40 beats at 150 BPM are 16 seconds, and one tick makes it a little more
  expect(view.getInt32(4, true)).toBe(10_241);
  expect(view.getFloat64(8, true)).toBeCloseTo(16.0016, 4);
  // The start of the music, the note and the mark at the end
  expect(view.getInt32(44, true)).toBe(3);
  expect(view.getInt32(48, true)).toBe(11);
});

test("three holds at once cannot be written", () => {
  const holds = [hold(4, 0, [8, 0]), hold(5, 6, [8, 6]), hold(6, 12, [8, 12])];
  expect(() => toSeq(chart(holds))).toThrow("three holds");
});

test("finds what the game could not play", () => {
  const faults = (notes: ReadonlyArray<Note>, level?: Chart["level"]) =>
    findFaults(chart(notes, level)).map(({ problem }) => problem);
  expect(faults([tap(4, 0), tap(4, 12), tap(5, 0)])).toEqual([]);
  expect(faults([tap(4, 1)], "easy")).toEqual(["not a lane of easy"]);
  expect(faults([tap(40, 0)])).toEqual(["outside the song"]);
  expect(faults([tap(5, 0), tap(4, 0)])).toEqual(["the notes are not in order"]);
  expect(faults([hold(4, 0, [4, 2])])).toEqual(["the joints are not in order"]);
  expect(faults([hold(4, 0, [8, 0]), hold(4, 4, [8, 4]), tap(6, 12)])).toEqual([
    "needs three fingers",
  ]);
  expect(faults([tap(4, 0), tap(4, 0)])).toEqual(["two notes in one place"]);
});
