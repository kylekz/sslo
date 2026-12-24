import { prizeNames, type PrizeOptions } from "@/lib/describe";
import type { $fetchMissionOptions } from "@/lib/functions/missions";
import { newPrizes } from "@/lib/new-prizes";
import {
  COUNT,
  DailyMission,
  EventGoal,
  type MissionLink,
  PassGoal,
  type RegularMission,
  type SongScope,
  WeeklyMission,
} from "@sslo/content/missions";
import {
  type GoalNames,
  NEW_GOALS,
  suggestLink,
  suggestText,
  suggestTitle,
} from "@sslo/content/missionTexts";
import type { Prize } from "@sslo/content/prizes";
import type { EventText } from "@sslo/content/texts";
import { Schema } from "effect";

export type MissionOptions = Awaited<ReturnType<typeof $fetchMissionOptions>>;

/** Where a mission is, which decides what it can ask for. */
export type MissionPlace = "event" | "pass" | RegularMission["period"];

export type AnyGoal = EventGoal | RegularMission["goal"];

/** What all missions have in common. */
export type MissionTask = {
  readonly title: EventText;
  readonly text: EventText;
  readonly goal: AnyGoal;
  readonly link: MissionLink | null;
};

/** A mission anywhere but in a star pass, where they give points. */
export type AnyMission = MissionTask & { readonly reward: Prize };

const nameIn = (all: ReadonlyArray<{ readonly code: number; readonly name: string }>) => {
  const names = new Map(all.map(({ code, name }) => [code, name]));
  return (code: number) => names.get(code) ?? `${code}`;
};

export const goalNames = (options: MissionOptions): GoalNames => ({
  ...prizeNames(options),
  song: nameIn(options.songs),
  member: nameIn(options.groups.flatMap(({ members }) => members)),
});

/** Songs that change every day, which only daily missions can be about. */
export type TodaysSongs = Exclude<Extract<AnyGoal, { kind: "songs" }>["songs"], SongScope>;

export const TODAYS_SONGS: ReadonlyArray<{ readonly scope: TodaysSongs; readonly label: string }> =
  [
    { scope: { kind: "group_of_the_day" }, label: "Any song of today’s album" },
    { scope: { kind: "song_of_the_day" }, label: "Today’s song" },
  ];

/** What a new mission can be about, with what it starts from. */
export const GOAL_KINDS: Readonly<
  Record<MissionPlace, ReadonlyArray<{ readonly label: string; readonly goal: AnyGoal }>>
> = (() => {
  const common = [
    { label: "Clear songs", goal: NEW_GOALS.songs },
    { label: "Get cards", goal: NEW_GOALS.cards },
    { label: "Power up cards", goal: NEW_GOALS.power_ups },
    { label: "Buy cards", goal: NEW_GOALS.purchases },
    { label: "Collect the attendance reward", goal: NEW_GOALS.attendance },
  ] as const;
  return {
    event: [
      ...common,
      { label: "Bonus for this tab", goal: { kind: "missions", of: "tab", count: "all" } },
      { label: "Bonus for the whole event", goal: { kind: "missions", of: "event", count: "all" } },
    ],
    pass: common,
    daily: [
      ...common,
      { label: "Finish other daily missions", goal: { kind: "missions", count: 4 } },
    ],
    weekly: [
      ...common,
      { label: "Finish other weekly missions", goal: { kind: "missions", count: 4 } },
      { label: "Finish the daily missions", goal: { kind: "daily_sets", count: 5 } },
    ],
  };
})();

/** Tells the kinds of goals apart, also the two bonuses. */
export const kindOf = (goal: AnyGoal): string =>
  "of" in goal ? `${goal.kind} ${goal.of}` : goal.kind;

const GOALS = {
  event: Schema.is(EventGoal),
  pass: Schema.is(PassGoal),
  daily: Schema.is(DailyMission.fields.goal),
  weekly: Schema.is(WeeklyMission.fields.goal),
};

/** Whether a goal is complete. A number that is being typed can be missing for a moment. */
export const isUsableGoal = (place: MissionPlace, goal: AnyGoal): boolean => GOALS[place](goal);

/** The texts and the link that fit a goal, until an admin writes others. */
export const suggestFor = (goal: AnyGoal, place: MissionPlace, options: MissionOptions) => {
  const limited = new Set(
    options.themes.flatMap(({ code, isLimited }) => (isLimited ? [code] : [])),
  );
  return {
    title: { english: suggestTitle(goal), korean: null } satisfies EventText,
    text: {
      english: suggestText(
        goal,
        goalNames(options),
        place === "daily" || place === "weekly" ? place : undefined,
      ),
      korean: null,
    } satisfies EventText,
    link: suggestLink(goal, (theme) => limited.has(theme)),
  };
};

/** What a mission can give. Random boxes are only in original events, so they cannot be chosen again. */
export const rewardKinds = (
  options: PrizeOptions,
): ReadonlyArray<{ readonly label: string; readonly prize: Prize }> => [
  {
    label: "Diamonds, points or headphones",
    prize: { kind: "currency", currency: "diamond", quantity: 10 },
  },
  ...newPrizes(options),
  { label: "Theme exchangers", prize: { kind: "theme_changer", quantity: 1 } },
];

/** The text as players see it. The number of a bonus changes with the missions it counts. */
export const textOf = ({ text }: Pick<MissionTask, "text">, count: number): string =>
  text.english.replaceAll(COUNT, count.toLocaleString("en"));
