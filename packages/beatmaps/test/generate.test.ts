import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SAMPLE_RATE, toSound } from "../src/audio.ts";
import { findBeats, hasSwing } from "../src/beats.ts";
import { findFaults, isSwung, LEVELS } from "../src/chart.ts";
import { describeSlots } from "../src/features.ts";
import { makeFitCheck } from "../src/fit.ts";
import { generateNotes, type Model } from "../src/generate.ts";
import { choosePart, secondsOf } from "../src/part.ts";
import { TICKS_PER_BEAT } from "../src/seq.ts";

const BPM = 120;
/** Where the first bar begins. */
const OFFSET = 0.25;
const SECONDS = 120;

/**
 * A drum computer: a kick on every beat, louder at the start of a bar, a snare on two and four, and a hi-hat. `offBeat`
 * is where the second hi-hat of each beat is, as a part of the beat.
 */
const drums = (offBeat = 0.5): Float32Array => {
  const samples = new Float32Array(SECONDS * SAMPLE_RATE);
  const hit = (seconds: number, pitch: number, length: number, loudness: number) => {
    const first = Math.round(seconds * SAMPLE_RATE);
    for (let index = 0; index < length * SAMPLE_RATE && first + index < samples.length; index++)
      samples[first + index] =
        (samples[first + index] ?? 0) +
        loudness *
          Math.sin((2 * Math.PI * pitch * index) / SAMPLE_RATE) *
          Math.exp((-6 * index) / (length * SAMPLE_RATE));
  };
  for (let eighth = 0; OFFSET + eighth * 0.25 < SECONDS; eighth++) {
    const beat = Math.floor(eighth / 2) + (eighth % 2) * offBeat;
    const seconds = OFFSET + (beat * 60) / BPM;
    hit(seconds, 7_000, 0.03, 0.1);
    if (eighth % 2 === 0) hit(seconds, 60, 0.15, eighth % 8 === 0 ? 0.6 : 0.3);
    if (eighth % 8 === 2 || eighth % 8 === 6) hit(seconds, 3_500, 0.08, 0.3);
  }
  return samples;
};

const samples = drums();
const sound = toSound(samples, samples);

test("finds the tempo and the first bar", () => {
  const { bpm, offset } = findBeats(sound);
  expect(bpm).toBe(BPM);
  expect(Math.abs(offset - OFFSET)).toBeLessThan(0.025);
});

test("takes whole bars from the start of the music", () => {
  const part = choosePart(sound, { bpm: BPM, offset: OFFSET });
  expect(part.start).toBeCloseTo(OFFSET, 3);
  expect(part.bars % 4).toBe(0);
  expect(part.fade).toBe(8);
  expect(secondsOf(part)).toBeCloseTo((part.bars + 1) * 2 + 8, 5);
});

test("can leave out an intro", () => {
  const part = choosePart(sound, { bpm: BPM, offset: OFFSET }, { skipped: 4, bars: 32 });
  expect(part.start).toBeCloseTo(OFFSET + 4 * 2, 3);
  expect(part).toMatchObject({ bars: 32, pickup: 0 });
});

test("makes charts the game can play, with fewer notes for easier levels", () => {
  const model: Model = JSON.parse(
    readFileSync(new URL("../src/model.json", import.meta.url), "utf8"),
  );
  const beats = SECONDS * (BPM / 60) - 2;
  const slots = describeSlots(sound, { bpm: BPM, offset: OFFSET, beats });
  const notes = generateNotes(model, slots);
  const tempos = [{ ticks: beats * TICKS_PER_BEAT + 1, bpm: BPM, beatsPerBar: 4 }];
  for (const level of LEVELS)
    expect(findFaults({ level, tempos, audioName: "", notes: notes[level] })).toEqual([]);
  expect(notes.easy.length).toBeGreaterThan(50);
  expect(notes.normal.length).toBeGreaterThan(notes.easy.length);
  expect(notes.hard.length).toBeGreaterThan(notes.normal.length);
  expect(generateNotes(model, slots)).toEqual(notes);
});

test("uses both sides equally", () => {
  const model: Model = JSON.parse(
    readFileSync(new URL("../src/model.json", import.meta.url), "utf8"),
  );
  const slots = describeSlots(sound, { bpm: BPM, offset: OFFSET, beats: 238 });
  const lanes = Array.from({ length: 8 }, (_, seed) => generateNotes(model, slots, { seed }).hard)
    .flat()
    .map(({ lane }) => lane);
  const left = lanes.filter((lane) => lane < 6).length;
  const right = lanes.filter((lane) => lane > 6).length;
  expect(Math.abs(left - right) / lanes.length).toBeLessThan(0.08);
});

test("puts the notes of a swung song on thirds of a beat", () => {
  const swung = drums(2 / 3);
  const shuffle = toSound(swung, swung);
  expect(hasSwing(shuffle, BPM)).toBe(true);
  expect(hasSwing(sound, BPM)).toBe(false);

  const { offset } = findBeats(shuffle, { bpm: BPM, isSwung: true });
  expect(Math.abs(offset - OFFSET)).toBeLessThan(0.025);

  const model: Model = JSON.parse(
    readFileSync(new URL("../src/model.json", import.meta.url), "utf8"),
  );
  // Checks need music that begins on a bar
  const song = shuffle.middle.slice(Math.round(OFFSET * SAMPLE_RATE));
  const cut = toSound(song, song);
  const { hard } = generateNotes(
    model,
    describeSlots(cut, { bpm: BPM, offset: 0, beats: 236, isSwung: true }),
  );
  expect(new Set(hard.map(({ tick }) => tick % TICKS_PER_BEAT))).toEqual(new Set([0, 170]));
  expect(isSwung(hard)).toBe(true);
  const tempos = [{ ticks: 236 * TICKS_PER_BEAT + 1, bpm: BPM, beatsPerBar: 4 }];
  expect(findFaults({ level: "hard", tempos, audioName: "", notes: hard })).toEqual([]);
  expect(makeFitCheck(cut)({ tempos, notes: hard }).score).toBeGreaterThan(0.9);
});
