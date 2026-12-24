import { expect, test } from "vitest";
import { SAMPLE_RATE, toSound } from "../src/audio.ts";
import type { Note } from "../src/chart.ts";
import { TICKS_PER_SLOT } from "../src/features.ts";
import { findFirstBeat } from "../src/first-beat.ts";
import { makeFitCheck } from "../src/fit.ts";
import { TICKS_PER_BEAT } from "../src/seq.ts";

const BPM = 120;
const BEATS = 80;
const SLOTS = BEATS * 4;
const SECONDS_PER_SLOT = 60 / BPM / 4;
/** The sixteenths of a bar with a sound. They are not regular, so that a moved copy does not fit as well. */
const RHYTHM = [0, 3, 6, 8, 11, 14];
/** The root of each bar's chord, in Hz. */
const ROOTS = [130.8, 174.6, 196, 220];

/** Short notes in the rhythm above, all from the chord of their bar. */
const song = (delay = 0): Float32Array => {
  const samples = new Float32Array((SLOTS * SECONDS_PER_SLOT + 5) * SAMPLE_RATE);
  for (let slot = 0; slot < SLOTS; slot++) {
    if (!RHYTHM.includes(slot % 16)) continue;
    const root = ROOTS[Math.floor(slot / 16) % ROOTS.length] ?? 0;
    const first = Math.round((slot * SECONDS_PER_SLOT + delay) * SAMPLE_RATE);
    for (let index = 0; index < 0.2 * SAMPLE_RATE; index++)
      for (const pitch of [root / 2, root, root * 1.5, root * 2])
        samples[first + index] =
          (samples[first + index] ?? 0) +
          0.15 *
            Math.sin((2 * Math.PI * pitch * index) / SAMPLE_RATE) *
            Math.exp((-12 * index) / SAMPLE_RATE);
  }
  return samples;
};
const soundOf = (samples: Float32Array) => toSound(samples, samples);

const notesAt = (moved: number): ReadonlyArray<Note> =>
  Array.from({ length: SLOTS }, (_, slot) => slot)
    .filter((slot) => RHYTHM.includes(slot % 16))
    .map((slot) => ({ tick: (slot + moved) * TICKS_PER_SLOT, lane: 0, joints: [] }));
const tempos = [{ ticks: BEATS * TICKS_PER_BEAT, bpm: BPM, beatsPerBar: 4 }];

test("knows notes that fit from notes that are a sixteenth late", () => {
  const check = makeFitCheck(soundOf(song()));
  expect(check({ tempos, notes: notesAt(0) }).score).toBeGreaterThan(0.95);
  expect(check({ tempos, notes: notesAt(1) }).score).toBeLessThan(0.5);
});

test("finds the bars that fit least", () => {
  const check = makeFitCheck(soundOf(song()));
  // The third four bars are a sixteenth late
  const notes = notesAt(0).map((note) =>
    note.tick >= 32 * TICKS_PER_BEAT && note.tick < 48 * TICKS_PER_BEAT
      ? { ...note, tick: note.tick + TICKS_PER_SLOT }
      : note,
  );
  expect(check({ tempos, notes }).weakest).toMatchObject({ from: 16, until: 24 });
});

test("measures how late the music is", () => {
  const early = makeFitCheck(soundOf(song()))({ tempos, notes: notesAt(0) }).delay;
  const late = makeFitCheck(soundOf(song(0.05)))({ tempos, notes: notesAt(0) }).delay;
  expect(late - early).toBe(50);
});

test.each([0, 1, 2, 3])("finds the first beat of the bar when it is %i beats later", (move) => {
  const offset = (-move * 60) / BPM;
  const found = findFirstBeat(soundOf(song()), { bpm: BPM, offset: offset + (60 / BPM) * 4 });
  expect(found.move).toBe(move);
  expect(found.lead).toBeGreaterThan(0.4);
});
