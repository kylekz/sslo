import { type MissionOptions, type MissionTask, suggestFor } from "@/lib/missions";
import type { PassMissionDesign, StarPassDesign } from "@/lib/server/starPassLibrary.server";
import { addDays } from "@sslo/content/koreanDays";
import type { PassGoal } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import {
  DAYS_IN_WEEK,
  levelAt,
  MOST_WEEKS,
  type PassLevel,
  pointsInRun,
} from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";

type Levels = ReadonlyArray<PassLevel>;

/** Something to do with many levels at once. Levels are counted from 1. */
export type LevelChange =
  /** The points go up by some after every few levels, as in the original game. */
  | {
      readonly kind: "points";
      readonly from: number;
      readonly to: number;
      readonly first: number;
      readonly more: number;
      readonly after: number;
    }
  /** The same reward for every second level, for example. Only free rewards can be left out. */
  | {
      readonly kind: "free";
      readonly from: number;
      readonly to: number;
      readonly every: number;
      readonly prize: Prize | null;
    }
  | {
      readonly kind: "premium";
      readonly from: number;
      readonly to: number;
      readonly every: number;
      readonly prize: Prize;
    }
  /** New levels are like the last one. */
  | { readonly kind: "count"; readonly count: number }
  | { readonly kind: "copy"; readonly source: Levels; readonly what: "all" | "points" | "rewards" };

export const changeLevels = (levels: Levels, change: LevelChange): Levels => {
  switch (change.kind) {
    case "points":
      return levels.map((level, index) => {
        const place = index + 1 - change.from;
        return place < 0 || index + 1 > change.to
          ? level
          : { ...level, points: change.first + change.more * Math.floor(place / change.after) };
      });
    case "free":
    case "premium":
      return levels.map((level, index) => {
        const place = index + 1 - change.from;
        if (place < 0 || index + 1 > change.to || place % change.every !== 0) return level;
        return change.kind === "free"
          ? { ...level, free: change.prize }
          : { ...level, premium: change.prize };
      });
    case "count": {
      const last = levels.at(-1);
      return last === undefined
        ? levels
        : Array.from(
            { length: change.count },
            (_, index) => levels[index] ?? { ...last, preview: null },
          );
    }
    case "copy": {
      const { source, what } = change;
      if (what === "all") return source;
      return levels.map((level, index) => {
        const other = source[index];
        if (other === undefined) return level;
        return what === "points"
          ? { ...level, points: other.points }
          : { ...other, points: level.points };
      });
    }
  }
};

type Points = Parameters<typeof pointsInRun>[0];

/** What players have after each week if they finish every mission. A whole week has every weekday, so any will do. */
export const weeksOf = (pass: Points) => {
  const start = "2026-01-04";
  return Array.from({ length: MOST_WEEKS }, (_, index) => {
    const points = pointsInRun(pass, {
      startsAt: `${start}T00:00`,
      endsAt: `${addDays(start, (index + 1) * DAYS_IN_WEEK)}T00:00`,
    });
    return { week: index + 1, points, level: levelAt(pass.levels, points) };
  });
};

const missionFor = (
  goal: PassGoal,
  points: number,
  options: MissionOptions,
): PassMissionDesign => ({
  code: null,
  goal,
  points,
  ...(suggestFor(goal, "pass", options) satisfies Omit<MissionTask, "goal">),
});

/** What a new pass starts with. Most of the original ones gave 150 points a day and 1,250 a week too. */
export const newContents = (
  options: MissionOptions,
): Pick<StarPassDesign, "levels" | "daily" | "weekly"> => {
  const level: PassLevel = {
    points: 0,
    free: { kind: "currency", currency: "rhythm_point", quantity: 1_000 },
    premium: { kind: "currency", currency: "diamond", quantity: 20 },
    preview: null,
  };
  return {
    levels: changeLevels(
      Array.from({ length: 30 }, () => level),
      { kind: "points", from: 1, to: 30, first: 30, more: 10, after: 2 },
    ),
    daily: Array.from({ length: DAYS_IN_WEEK }, () => [
      missionFor({ ...NEW_GOALS.attendance, count: 1 }, 50, options),
      missionFor({ ...NEW_GOALS.songs, count: 5 }, 50, options),
      missionFor({ ...NEW_GOALS.cards, count: 10 }, 50, options),
    ]),
    weekly: Array.from({ length: 2 }, () => [
      missionFor({ ...NEW_GOALS.songs, count: 30 }, 450, options),
      missionFor({ ...NEW_GOALS.cards, count: 50 }, 400, options),
      missionFor({ ...NEW_GOALS.power_ups, count: 30 }, 400, options),
    ]),
  };
};
