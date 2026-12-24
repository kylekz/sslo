import { expect, test } from "vitest";
import { type Chart, toSeq } from "../src/chart.ts";
import { isSameSong, readChart, secondsOfAudio, secondsOfChart } from "../src/recording.ts";
import { encodeSeq, TICKS_PER_BEAT } from "../src/seq.ts";

/** The first and the last page of an Ogg Vorbis file, without any sound. */
const ogg = (seconds: number, speakers = 2, rate = 44_100): Uint8Array => {
  const bytes = new Uint8Array(200);
  const view = new DataView(bytes.buffer);
  const write = (text: string, at: number) => bytes.set(new TextEncoder().encode(text), at);
  write("OggS", 0);
  bytes[26] = 1;
  write("\u0001vorbis", 28);
  bytes[28 + 11] = speakers;
  view.setUint32(28 + 12, rate, true);
  write("OggS", 120);
  view.setBigInt64(126, BigInt(seconds * rate), true);
  return bytes;
};

const chart: Chart = {
  level: "easy",
  tempos: [{ ticks: 100 * TICKS_PER_BEAT + 1, bpm: 120, beatsPerBar: 4 }],
  audioName: "",
  notes: [{ tick: 1_024, lane: 4, joints: [] }],
};

test("reads the length of audio, and refuses what the game cannot play", () => {
  expect(secondsOfAudio(ogg(49))).toBe(49);
  expect(secondsOfAudio(ogg(49, 1))).toBeUndefined();
  expect(secondsOfAudio(ogg(49, 2, 48_000))).toBeUndefined();
  expect(secondsOfAudio(new TextEncoder().encode("ID3 this is an MP3 file"))).toBeUndefined();
  expect(secondsOfAudio(new Uint8Array())).toBeUndefined();
});

test("reads only charts that can be played on their level", () => {
  const bytes = encodeSeq(toSeq(chart));
  expect(readChart(bytes, "easy")).toEqual(chart);
  expect(readChart(bytes, "hard")).toBeUndefined();
  expect(readChart(bytes.subarray(0, 500), "easy")).toBeUndefined();
  expect(readChart(new Uint8Array(100), "easy")).toBeUndefined();
  expect(readChart(encodeSeq(toSeq({ ...chart, notes: [] })), "easy")).toBeUndefined();
  const [tempo] = chart.tempos;
  const slower = { ...chart, tempos: tempo === undefined ? [] : [tempo, { ...tempo, bpm: 60 }] };
  expect(readChart(encodeSeq(toSeq(slower)), "easy")).toBeUndefined();
});

test("notices charts of another song", () => {
  expect(secondsOfChart(chart)).toBeCloseTo(50, 2);
  expect(isSameSong(49, chart)).toBe(true);
  expect(isSameSong(52, chart)).toBe(false);
  expect(isSameSong(30, chart)).toBe(false);
});
