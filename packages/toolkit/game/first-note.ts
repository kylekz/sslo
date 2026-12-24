/** Watches the first note of a song fall, to find out when the song began. The game does not tell it in any other way. */
import { RINGS, SCREEN } from "./touches.ts";

/** Small pictures arrive 60 times a second, and the notes are still easy to see. */
export const FRAME = { width: 400, height: 180 };
const COLOURS = 3;
export const FRAME_SIZE = FRAME.width * FRAME.height * COLOURS;

const SCALE = FRAME.width / SCREEN.width;
const RING = {
  middle: ((RINGS.left + RINGS.right) / 2) * SCALE,
  width: (RINGS.right - RINGS.left) * SCALE,
  y: RINGS.y * SCALE,
};
/** All lanes begin at the same point above the middle. */
const LANES_BEGIN = 10;

/**
 * How many milliseconds before its ring an easy note is at each height, measured in the game. Harder levels have the
 * same path, but faster.
 */
const PATH = [
  [45, 1077],
  [50, 987],
  [55, 916],
  [60, 837],
  [70, 703],
  [80, 588],
  [90, 498],
  [100, 402],
  [110, 313],
  [120, 239],
  [130, 166],
  [140, 114],
  [150, 44],
  [RING.y, 0],
] as const;
/** What a level can make of these times. */
const SPEEDS = { fastest: 0.4, slowest: 1.5 };

const untilRing = (y: number): number | undefined => {
  const next = PATH.findIndex(([height]) => height >= y);
  const [from, to] = [PATH[next - 1], PATH[next]];
  if (from === undefined || to === undefined) return undefined;
  return from[1] + ((to[1] - from[1]) * (y - from[0])) / (to[0] - from[0]);
};

/** The middle of a note is white or a light yellow. */
const BRIGHT = 205;
const YELLOW = 60;
/** At least half of a lane is darker than this before the first note. Loading screens are light all over. */
const DARK = 120;
/** How high a note is, from far away to close. */
const NOTE_HEIGHT = { smallest: 2, largest: 24 };

/** How bright a lane is at each height, from its far end to the lower edge of the screen. */
const brightnessOf = (frame: Uint8Array, lane: number): ReadonlyArray<number> =>
  Array.from({ length: FRAME.height - PATH[0][0] }, (_, index) => {
    const y = PATH[0][0] + index;
    const x =
      RING.middle + (lane / 12 - 0.5) * RING.width * ((y - LANES_BEGIN) / (RING.y - LANES_BEGIN));
    const light = [-1, 0, 1].map((side) => {
      const at = (y * FRAME.width + Math.round(x) + side) * COLOURS;
      const [red = 0, green = 0, blue = 0] = frame.subarray(at, at + COLOURS);
      return Math.min(red, green, blue + YELLOW);
    });
    return light.reduce((sum, one) => sum + one, 0) / light.length;
  });

/** How long it takes everything bright on a lane to reach the ring, if it is a note. */
const notesOn = (frame: Uint8Array, lane: number): ReadonlyArray<number> => {
  const lights = brightnessOf(frame, lane);
  if (lights.filter((light) => light < DARK).length < lights.length / 2) return [];
  const found: Array<number> = [];
  let height = 0;
  for (const [index, light] of [...lights, 0].entries()) {
    if (light > BRIGHT) {
      height++;
      continue;
    }
    const until = untilRing(PATH[0][0] + index - (height + 1) / 2);
    if (height >= NOTE_HEIGHT.smallest && height <= NOTE_HEIGHT.largest && until !== undefined)
      found.push(until);
    height = 0;
  }
  return found;
};

interface Sighting {
  readonly seenAt: number;
  readonly until: number;
}

/** Sightings of the same note are at most this many milliseconds away from its path. */
const TOLERANCE = 12;
/**
 * A note has to be seen this often, on this much of its path, and this close to its ring. Lights in the background never
 * move like that. The rest of the way is long enough to get a finger ready.
 */
const ENOUGH = { sightings: 8, path: 500, until: 330 };
/** Older sightings belong to something else. */
const MEMORY = 2000;

/** The straight line through sightings of a note, as the moment it reaches its ring. */
const arrivalOf = (sightings: ReadonlyArray<Sighting>): number => {
  const mean = (read: (sighting: Sighting) => number) =>
    sightings.reduce((sum, sighting) => sum + read(sighting), 0) / sightings.length;
  const seenAt = mean((sighting) => sighting.seenAt);
  const until = mean((sighting) => sighting.until);
  const slope =
    mean((one) => (one.seenAt - seenAt) * (one.until - until)) /
    mean((one) => (one.until - until) ** 2);
  return seenAt - slope * until;
};

/** Takes one picture after the other, and says when a note reaches the ring of this lane once that is certain. */
export const noteWatcher = (lane: number) => {
  let sightings: ReadonlyArray<Sighting> = [];

  return (frame: Uint8Array, seenAt: number): number | undefined => {
    const now = notesOn(frame, lane).map((until) => ({ seenAt, until }));
    sightings = [...sightings.filter((old) => seenAt - old.seenAt < MEMORY), ...now];
    let best: ReadonlyArray<Sighting> = [];
    for (const last of now.filter(({ until }) => until < ENOUGH.until))
      for (const first of sightings) {
        const path = first.until - last.until;
        const speed = (last.seenAt - first.seenAt) / path;
        if (path < ENOUGH.path || speed < SPEEDS.fastest || speed > SPEEDS.slowest) continue;
        const arrival = last.seenAt + speed * last.until;
        const same = sightings.filter(
          (one) => Math.abs(one.seenAt + speed * one.until - arrival) < TOLERANCE,
        );
        if (same.length > best.length) best = same;
      }
    return best.length < ENOUGH.sightings ? undefined : arrivalOf(best);
  };
};
