/** Plays a song in the emulator. It touches the lanes at the times in the beatmap, so it never hears the music. */
import { countNotes, fromSeq, type Level } from "@sslo/beatmaps/chart";
import { decodeSeq } from "@sslo/beatmaps/seq";
import { readOriginals } from "../songs/originals.ts";
import { ADB, becomeRoot, tap } from "./emulator.ts";
import { FRAME, FRAME_SIZE, noteWatcher } from "./first-note.ts";
import { encodeTouches, type Touch, touchesFor } from "./touches.ts";

interface Song {
  readonly code: number;
  readonly level: Level;
  /** Undefined for songs that are still as in the game's own files. */
  readonly beatmap: Uint8Array | undefined;
}

/** In the coordinates of a screenshot. */
const START = { x: 830, y: 425 };
const TRY_AGAIN = { x: 313, y: 308 };

/** How long a picture takes from the game to here, in milliseconds. With this value, nearly every note is super perfect. */
const SCREEN_DELAY = 30;
/** Loading and an intro with the cards come before the first note. */
const LONGEST_INTRO = 90_000;
/** The system wakes this program a little late, so it waits actively for the last moment. */
const LAST_MOMENT = 2;

/** Which of the emulator's touch screens belongs to the display that is on. */
const TOUCH_SCREEN = "virtio_input_multi_touch_1";

export const pressStart = async (isAgain: boolean): Promise<void> => {
  const { x, y } = isAgain ? TRY_AGAIN : START;
  await tap(x, y);
};

/** Raw pictures of the screen. Screenshots are far too slow for this. */
async function* recordScreen(): AsyncGenerator<Uint8Array> {
  const size = `${FRAME.width}x${FRAME.height}`;
  await using recorder = Bun.spawn(
    [ADB, "exec-out", `screenrecord --output-format=raw-frames --size ${size} -`],
    { stdout: "pipe", stderr: "ignore" },
  );
  const frame = new Uint8Array(FRAME_SIZE);
  let filled = 0;
  for await (const chunk of recorder.stdout) {
    let rest = chunk;
    while (rest.length > 0) {
      const part = rest.subarray(0, FRAME_SIZE - filled);
      frame.set(part, filled);
      filled += part.length;
      rest = rest.subarray(part.length);
      if (filled < FRAME_SIZE) continue;
      yield frame;
      filled = 0;
    }
  }
}

/** Waits for the first note, and returns when it reaches its ring. */
const findFirstNote = async (lane: number): Promise<number> => {
  const watch = noteWatcher(lane);
  const end = performance.now() + LONGEST_INTRO;
  for await (const frame of recordScreen()) {
    const now = performance.now();
    const arrival = watch(frame, now);
    if (arrival !== undefined) return arrival - SCREEN_DELAY;
    if (now > end) break;
  }
  throw new Error("No first note came. Is the song on the screen?");
};

const waitUntil = async (time: number): Promise<void> => {
  const rest = time - performance.now() - LAST_MOMENT;
  if (rest > 0) await Bun.sleep(rest);
  while (performance.now() < time);
};

/** Returns by how many milliseconds the latest touch missed its time. */
const send = async (touches: ReadonlyArray<Touch>, begin: number): Promise<number> => {
  const [device] = (
    await Bun.$`${ADB} shell ${`grep -lx ${TOUCH_SCREEN} /sys/class/input/event*/device/name`}`.text()
  ).split("/device");
  const path = device?.replace("/sys/class", "/dev");
  await using screen = Bun.spawn([ADB, "shell", "-T", `cat > ${path}`], { stdin: "pipe" });
  let latest = 0;
  for (const [at, together] of Map.groupBy(touches, (touch) => touch.at)) {
    await waitUntil(begin + at);
    latest = Math.max(latest, performance.now() - begin - at);
    await screen.stdin.write(encodeTouches(together));
    await screen.stdin.flush();
  }
  await screen.stdin.end();
  return latest;
};

const originalBeatmap = async ({ code, level }: Song): Promise<Uint8Array> => {
  const song = (await readOriginals()).find((original) => original.code === code);
  if (song === undefined) throw new Error(`There is no beatmap for song ${code}`);
  return Bun.file(song.charts[level]).bytes();
};

/** Plays the song that the game has just started. */
export const play = async (song: Song): Promise<void> => {
  const chart = fromSeq(decodeSeq(song.beatmap ?? (await originalBeatmap(song))));
  const touches = touchesFor(chart);
  const [first] = touches;
  if (first === undefined) throw new Error("The beatmap has no notes");
  await becomeRoot();
  const arrival = await findFirstNote(first.lane);
  const latest = await send(touches, arrival - first.at);
  console.warn(
    `Played ${countNotes(chart.notes)} notes. The latest touch was ${latest.toFixed(1)} milliseconds late`,
  );
};
