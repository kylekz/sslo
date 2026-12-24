/**
 * Proves that seq.ts writes files as the original studio did: it reads every chart of the game, works out all of its
 * header again and compares the bytes. Then it changes one chart a little and reads it back.
 */
import { countNotes, findFaults, fromSeq, LEVELS, type Note, toSeq } from "@sslo/beatmaps/chart";
import { decodeSeq, encodeSeq } from "@sslo/beatmaps/seq";
import { readOriginals } from "./originals.ts";

/** Some originals have 0 here, where the number of beats belongs. The game does not use it. */
const BEAT_COUNT = { from: 52, to: 56 };

const isSame = (one: Uint8Array, other: Uint8Array): boolean => Buffer.compare(one, other) === 0;

const withoutBeatCount = (bytes: Uint8Array): Uint8Array =>
  Uint8Array.from(bytes).fill(0, BEAT_COUNT.from, BEAT_COUNT.to);

/** Two notes on the same tick can be in any order. */
const inOrder = (notes: ReadonlyArray<Note>): ReadonlyArray<Note> =>
  notes.toSorted((one, other) => one.tick - other.tick || one.lane - other.lane);

export const checkFormat = async (): Promise<void> => {
  const originals = await readOriginals();
  const files = originals.flatMap(({ code, charts }) =>
    LEVELS.map((level) => ({ name: `${code} ${level}`, file: charts[level] })),
  );
  const results = await Promise.all(
    files.map(async ({ name, file }) => {
      const bytes = await Bun.file(file).bytes();
      const written = encodeSeq(decodeSeq(bytes));
      const isAlmost = isSame(withoutBeatCount(bytes), withoutBeatCount(written));
      return { name, result: isSame(bytes, written) ? "same" : isAlmost ? "almost" : "different" };
    }),
  );
  for (const [result, own] of Map.groupBy(results, (row) => row.result))
    console.warn(
      `${result}: ${own.length}${result === "different" ? ` (${own.map(({ name }) => name).join(", ")})` : ""}`,
    );

  const [first] = originals;
  if (first === undefined) throw new Error("There are no original songs. Build the tables first");
  const chart = fromSeq(decodeSeq(await Bun.file(first.charts.easy).bytes()));
  const [note, ...others] = chart.notes;
  if (note === undefined) throw new Error("the first chart is empty");
  const moved = {
    ...note,
    lane: note.lane === 0 ? 4 : 0,
    joints: [{ tick: note.tick + 128, lane: 0 }],
  };
  const changed = { ...chart, notes: [moved, ...others] };
  const back = fromSeq(decodeSeq(encodeSeq(toSeq(changed))));
  if (!Bun.deepEquals(inOrder(back.notes), inOrder(changed.notes)) || findFaults(back).length > 0)
    throw new Error("the changed chart is not the same after reading it back");
  console.warn(`changed: ${countNotes(chart.notes)} notes became ${countNotes(back.notes)}`);
};
