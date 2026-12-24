import { GRADE_LETTERS } from "./grades.ts";
import {
  type CardScope,
  COUNT,
  type DeedGoal,
  type EventGoal,
  type MissionLink,
  type MissionPeriod,
  type RegularGoal,
  type RegularMission,
  type SongGoal,
  TODAYS_GROUP,
  TODAYS_SONG,
} from "./missions.ts";
import type { PrizeNames } from "./prizes.ts";

/** Finds the names of things that missions are about, by their numbers. */
export type GoalNames = Pick<PrizeNames, "theme" | "group" | "artist"> & {
  readonly song: (code: number) => string;
  /** By the number an artist has in one album. */
  readonly member: (code: number) => string;
};

const MODES = ["easy mode", "normal mode", "hard mode"] as const;

const number = (amount: number): string => amount.toLocaleString("en");
const times = (count: number): string => (count === 1 ? "1 time" : `${number(count)} times`);
const cardWord = (count: number): string => (count === 1 ? "card" : "cards");
const list = new Intl.ListFormat("en");

const describeSongs = (goal: SongGoal, names: GoalNames): string => {
  const { songs, count, isDistinct } = goal;
  const album = songs.kind === "group" ? ` of ${names.group(songs.group)}` : "";
  const what = (): string => {
    switch (songs.kind) {
      case "song":
        return `'${names.song(songs.song)}' ${times(count)}`;
      case "group_of_the_day":
        return `any song by ${TODAYS_GROUP} ${times(count)}`;
      case "song_of_the_day":
        return `${TODAYS_SONG} by ${TODAYS_GROUP} ${times(count)}`;
      default:
        return isDistinct && count > 1
          ? `${number(count)} different songs${album}`
          : `any song${album} ${times(count)}`;
    }
  };
  const results = [
    goal.maxMisses === 0 && "3 stars",
    goal.maxMisses !== null && goal.maxMisses > 0 && `${number(goal.maxMisses)} MISS or fewer`,
    goal.isFullCombo && "a full combo",
    goal.maxGoods === 0 && "0 GOOD",
    goal.maxGoods !== null && goal.maxGoods > 0 && `${number(goal.maxGoods)} GOOD or fewer`,
    goal.minSuperPerfects !== null && `${number(goal.minSuperPerfects)} S.PERFECT or more`,
    goal.minScore !== null && `${number(goal.minScore)} points or more`,
  ].filter((result) => result !== false);
  const condition = results.length === 0 ? "" : ` with ${list.format(results)}`;
  const mode = goal.difficulty === null ? "any mode" : MODES[goal.difficulty];
  return `Clear ${what()}${condition} (${mode})`;
};

const describeGrade = (grade: 0 | 1 | 2 | 3 | 4): string => {
  if (grade === 0) return "any Grade";
  return grade === 4 ? "R Grade" : `${GRADE_LETTERS[grade]} Grade or above`;
};

const describeCards = (cards: CardScope, names: GoalNames): string => {
  const of = (member: number | null) => (member === null ? "" : ` of ${names.member(member)}`);
  switch (cards.kind) {
    case "any":
      return "";
    case "artist":
      return ` of ${names.artist(cards.artist)}`;
    case "group":
      return `${of(cards.member)} from ${names.group(cards.group)}`;
    case "theme":
      return `${of(cards.member)} from '${names.theme(cards.theme)}'`;
  }
};

const PERIODS = { daily: "daily", weekly: "weekly" } satisfies Record<MissionPeriod, string>;

/** The text for a mission in English, in words like those of the original game. An admin can change it. */
export const suggestText = (
  goal: EventGoal | RegularGoal,
  names: GoalNames,
  /** Where a daily or weekly mission is. */
  period: MissionPeriod = "daily",
): string => {
  switch (goal.kind) {
    case "songs":
      return describeSongs(goal, names);
    case "cards": {
      const kind = `${goal.isPrism ? "Prism " : ""}${cardWord(goal.count)}`;
      const unique = goal.isDistinct ? " without duplicates" : "";
      const upgrades = `upgrade ${goal.includesUpgrades ? "included" : "not included"}`;
      return `Obtain ${number(goal.count)} ${kind}${describeCards(goal.cards, names)}${unique} (${describeGrade(goal.grade)} / ${upgrades})`;
    }
    case "power_ups": {
      const album = goal.group === null ? "" : ` from ${names.group(goal.group)}`;
      const verb = goal.isSuccess ? "Successfully power up" : "Try to power up";
      return `${verb} cards${album} ${times(goal.count)} (${describeGrade(goal.grade)})`;
    }
    case "purchases":
      return `Purchase ${number(goal.count)} ${cardWord(goal.count)} from the shop`;
    case "attendance":
      return `Collect the attendance reward on ${goal.count === 1 ? "1 day" : `${number(goal.count)} days`}`;
    case "missions": {
      if (!("of" in goal)) return `Clear ${number(goal.count)} ${PERIODS[period]} missions`;
      const where = goal.of === "tab" ? "missions above" : "missions of this event";
      return goal.count === "all"
        ? `Clear all ${COUNT} ${where}`
        : `Clear ${number(goal.count)} ${where} or more`;
    }
    case "daily_sets":
      return `Complete [Daily Mission Clear] ${times(goal.count)}`;
  }
};

/** The text of a daily or weekly mission outside the game, where nothing fills in what the server picks each day. */
export const readableText = ({ text, goal }: Pick<RegularMission, "text" | "goal">): string =>
  text.english
    .replaceAll(COUNT, number(goal.count))
    .replaceAll(TODAYS_GROUP, "today’s album")
    .replaceAll(TODAYS_SONG, "today’s song");

/** The heading above the text. */
export const suggestTitle = (goal: EventGoal | RegularGoal): string => {
  switch (goal.kind) {
    case "songs":
      if (goal.minScore !== null) return "Achieve Score";
      return goal.isFullCombo ? "Full Combo" : "Song Clear";
    case "cards":
      return goal.isPrism ? "Obtain Prism Card" : "Obtain Card";
    case "power_ups":
      return goal.isSuccess ? "Power Up Success" : "Power Up Attempt";
    case "purchases":
      return "Card Purchase";
    case "attendance":
      return "Attendance";
    case "missions":
      return "Mission All Clear";
    case "daily_sets":
      return "Daily Mission Clear";
  }
};

/** Where a player can do it. */
export const suggestLink = (
  goal: EventGoal | RegularGoal,
  isLimited: (theme: number) => boolean,
): MissionLink | null => {
  switch (goal.kind) {
    case "songs": {
      const { songs, difficulty } = goal;
      return songs.kind === "group_of_the_day" || songs.kind === "song_of_the_day"
        ? { kind: "songs_of_the_day" }
        : { kind: "songs", songs, difficulty };
    }
    case "cards": {
      const { cards } = goal;
      const isInLimitedPacks = cards.kind === "theme" && isLimited(cards.theme);
      return { kind: "shop", tab: isInLimitedPacks ? "limited_packs" : "card_packs" };
    }
    case "power_ups":
      return { kind: "cards" };
    case "purchases":
      return { kind: "shop", tab: "card_packs" };
    default:
      return null;
  }
};

/** What a new mission of each kind starts with. */
export const NEW_GOALS = {
  songs: {
    kind: "songs",
    songs: { kind: "any" },
    difficulty: null,
    maxMisses: null,
    maxGoods: null,
    minSuperPerfects: null,
    minScore: null,
    isFullCombo: false,
    isDistinct: false,
    count: 5,
  },
  cards: {
    kind: "cards",
    cards: { kind: "any" },
    grade: 0,
    isPrism: false,
    includesUpgrades: true,
    isDistinct: false,
    count: 10,
  },
  power_ups: { kind: "power_ups", group: null, grade: 0, isSuccess: false, count: 10 },
  purchases: { kind: "purchases", count: 10 },
  attendance: { kind: "attendance", count: 3 },
} as const satisfies { readonly [Kind in DeedGoal["kind"]]: Extract<DeedGoal, { kind: Kind }> };
