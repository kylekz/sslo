/** Makes the notes of a chart from what the model heard in the song. */
import { BOARDS, endOf, type Level, LEVELS, type Note, PLACES, SMALLEST_GAP } from "./chart.ts";
import { FEATURES, type Slots } from "./features.ts";
import { type Network, predict, randomFrom } from "./network.ts";
import { tickOf } from "./seq.ts";
import {
  type Counted,
  type Gesture,
  laneKey,
  slotsBetween,
  type Style,
  type Styles,
} from "./style.ts";

export interface Model {
  readonly network: Network;
  readonly styles: Styles;
}

/** What the network answers for each level: whether there is a note, a long one, or two at once. */
export const QUESTIONS = ["note", "hold", "chord"] as const;
type Question = (typeof QUESTIONS)[number];

type Guess = (question: Question, level: Level, slot: number) => number;

/** Music repeats, so a place counts more if the same place a few bars away sounds like a note too. */
const REPEATS_IN_BEATS = [-32, -16, 16, 32];
const REPEAT_WEIGHT = 0.35;

/** Shorter holds than this feel like a tap. */
const SHORTEST_HOLD = 96;

const listen = (network: Network, { count, swing, rows }: Slots): Guess => {
  const answers = predict(network, rows);
  return (question, level, slot) => {
    const column = QUESTIONS.indexOf(question) * LEVELS.length + LEVELS.indexOf(level);
    const at = (place: number) => answers[place * network.outputs + column] ?? 0;
    const others = REPEATS_IN_BEATS.map((beats) => slot + beats * PLACES[swing].length).filter(
      (place) => place >= 0 && place < count,
    );
    if (others.length === 0) return at(slot);
    const echo = others.reduce((sum, place) => sum + at(place), 0) / others.length;
    return (1 - REPEAT_WEIGHT) * at(slot) + REPEAT_WEIGHT * echo;
  };
};

const sumOf = (values: Iterable<number>): number => {
  let sum = 0;
  for (const value of values) sum += value;
  return sum;
};

const highest = (
  places: ReadonlyArray<number>,
  score: (place: number) => number,
  count: number,
): ReadonlyArray<number> =>
  places
    .toSorted((one, other) => score(other) - score(one))
    .slice(0, Math.round(count))
    .sort((one, other) => one - other);

/** Three of four original charts have notes at fewer places in a second than this. */
const MOST_PER_SECOND = { easy: 1.8, normal: 2.85, hard: 3.9 } as const;
/** How much of a song has no notes, at the start and while it fades out. */
const QUIET_SECONDS = 12;

/** Picks where notes go. Harder charts come first, because an easy chart is a harder one with notes left out. */
const choosePlaces = (guess: Guess, { count, seconds }: Slots, amount: number) => {
  const all = Array.from({ length: count }, (_, slot) => slot);
  const pick = (level: Level, from: ReadonlyArray<number>) =>
    highest(
      from,
      (slot) => guess("note", level, slot),
      // Adding up the chances gives the number of notes an original chart would have
      amount *
        Math.min(
          MOST_PER_SECOND[level] * (seconds - QUIET_SECONDS),
          sumOf(all.map((slot) => guess("note", level, slot))),
        ),
    );
  const hard = pick("hard", all);
  const normal = pick("normal", hard);
  return { hard, normal, easy: pick("easy", normal) };
};

/** Picks one of the counted things, common ones more often. */
const draw = <A>(options: Counted<A>, random: () => number): A | undefined => {
  let left = random() * sumOf(options.map(([, times]) => times));
  for (const [value, times] of options) {
    left -= times;
    if (left <= 0) return value;
  }
  return options.at(-1)?.[0];
};

const lengthOf = (gesture: Gesture): number => gesture.at(-1)?.[0] ?? 0;

const chooseGesture = (
  { gestures }: Style,
  lanes: ReadonlySet<number>,
  lane: number,
  ticksLeft: number,
  wantsHold: boolean,
  random: () => number,
): Gesture => {
  const gap = slotsBetween(0, ticksLeft);
  const fitting = (gestures[`${gap}`] ?? []).filter(
    ([gesture]) =>
      lengthOf(gesture) >= SHORTEST_HOLD === wantsHold &&
      lengthOf(gesture) + SMALLEST_GAP <= ticksLeft &&
      gesture.every(([, move]) => lanes.has(lane + move)),
  );
  return draw(fitting, random) ?? [];
};

const chooseLane = (
  { lanes }: Style,
  allowed: ReadonlySet<number>,
  gap: number,
  last: number,
  beforeLast: number,
  random: () => number,
): number => {
  const enough = (options: Counted<number>) => sumOf(options.map(([, times]) => times)) >= 20;
  const exact = lanes[laneKey(gap, last, beforeLast)] ?? [];
  const options = enough(exact) ? exact : (lanes[laneKey(gap, last)] ?? []);
  return (
    draw(
      options.filter(([lane]) => allowed.has(lane)),
      random,
    ) ?? BOARDS.easy.lanes[1]
  );
};

/** A hold needs this much time before the next note, so that the hand is free again. */
const SLOTS_FOR_HOLD = 3;

const writeNotes = (
  level: Level,
  places: ReadonlyArray<number>,
  { count, swing }: Slots,
  guess: Guess,
  style: Style,
  random: () => number,
): ReadonlyArray<Note> => {
  const allowed = new Set<number>(BOARDS[level].lanes);
  const inBeat = PLACES[swing];
  /** As many of the places as the model expects, starting with those it is most sure of. */
  const likely = (question: Question, from: ReadonlyArray<number>) =>
    new Set(
      highest(
        from,
        (slot) => guess(question, level, slot),
        sumOf(places.map((slot) => guess(question, level, slot))),
      ),
    );
  const chords = likely("chord", places);
  const holds = likely(
    "hold",
    places.filter((slot, index) => (places[index + 1] ?? count) - slot >= SLOTS_FOR_HOLD),
  );
  const notes: Array<Note> = [];
  let last: number = BOARDS.easy.lanes[2];
  let beforeLast: number = BOARDS.easy.lanes[1];
  let lastTick = 0;
  for (const [index, slot] of places.entries()) {
    const tick = tickOf(slot, inBeat);
    const ticksLeft = tickOf(places[index + 1] ?? count, inBeat) - tick;
    const both = chords.has(slot) ? draw(style.chords, random) : undefined;
    const pair = both !== undefined && random() < 0.5 ? both.toReversed() : both;
    const lane =
      pair?.[0] ??
      chooseLane(style, allowed, slotsBetween(lastTick, tick), last, beforeLast, random);
    const gesture = chooseGesture(style, allowed, lane, ticksLeft, holds.has(slot), random);
    const note = {
      tick,
      lane,
      joints: gesture.map(([ticks, move]) => ({ tick: tick + ticks, lane: lane + move })),
    };
    notes.push(note);
    if (pair?.[1] !== undefined) notes.push({ tick, lane: pair[1], joints: [] });
    beforeLast = last;
    last = pair?.[1] ?? note.joints.at(-1)?.lane ?? lane;
    lastTick = endOf(note);
  }
  return notes;
};

export interface Wishes {
  /** 1 for as many notes as the original game would have. */
  readonly amount?: number;
  /** Another number gives other lanes and holds. */
  readonly seed?: number;
}

/** The notes of all three charts. The same wishes always give the same notes. */
export const generateNotes = (
  { network, styles }: Model,
  slots: Slots,
  { amount = 1, seed = 7 }: Wishes = {},
) => {
  if (network.inputs !== FEATURES) throw new Error("the model is for other features, run learn.ts");
  const guess = listen(network, slots);
  const places = choosePlaces(guess, slots, amount);
  const write = (level: Level) =>
    writeNotes(level, places[level], slots, guess, styles[level], randomFrom(seed));
  return { easy: write("easy"), normal: write("normal"), hard: write("hard") };
};
