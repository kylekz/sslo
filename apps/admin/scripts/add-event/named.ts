/** Puts the numbers of the panel where a description has the names of songs, albums and themes. */
import type { MissionOptions } from "@/lib/missions";
import type { EventGoal, PassGoal, SongScope } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import type { Prize } from "@sslo/content/prizes";
import type { NamedDeed, NamedGoal, NamedReward } from "./event";

const DIFFICULTIES = { easy: 0, normal: 1, hard: 2 } as const;
const GRADES = { C: 0, B: 1, A: 2, S: 3, R: 4 } as const;

/** Finds the number of a song, album or theme. */
const numberOf = (
  all: ReadonlyArray<{ readonly code: number; readonly name: string }>,
  name: string,
): number => {
  const [found, another] = all.filter((one) => one.name === name);
  if (found === undefined) throw new Error(`the panel has nothing called ${name}`);
  if (another !== undefined) throw new Error(`the panel has more than one thing called ${name}`);
  return found.code;
};

const songsOf = (
  { song, album }: Extract<NamedDeed, { kind: "songs" }>,
  { songs, groups }: MissionOptions,
): SongScope => {
  const group = album === undefined ? undefined : numberOf(groups, album);
  if (song !== undefined) {
    const choice = songs.filter((one) => group === undefined || one.group === group);
    return { kind: "song", song: numberOf(choice, song) };
  }
  return group === undefined ? { kind: "any" } : { kind: "group", group };
};

export const deedOf = (deed: NamedDeed, options: MissionOptions): PassGoal => {
  switch (deed.kind) {
    case "songs": {
      const { difficulty, isWithoutMiss, isFullCombo = false, count } = deed;
      return {
        ...NEW_GOALS.songs,
        songs: songsOf(deed, options),
        difficulty: difficulty === undefined ? null : DIFFICULTIES[difficulty],
        maxMisses: isWithoutMiss === true ? 0 : null,
        isFullCombo,
        count,
      };
    }
    case "cards": {
      const { theme, grade = "C", isWithoutUpgrades = false, count } = deed;
      return {
        ...NEW_GOALS.cards,
        cards:
          theme === undefined
            ? { kind: "any" }
            : { kind: "theme", theme: numberOf(options.themes, theme), member: null },
        grade: GRADES[grade],
        includesUpgrades: !isWithoutUpgrades,
        count,
      };
    }
    case "power_ups": {
      const { album, grade = "C", count } = deed;
      return {
        ...NEW_GOALS.power_ups,
        group: album === undefined ? null : numberOf(options.groups, album),
        grade: GRADES[grade],
        isSuccess: true,
        count,
      };
    }
  }
};

export const goalOf = (goal: NamedGoal, options: MissionOptions): EventGoal =>
  goal.kind === "all" ? { kind: "missions", of: goal.of, count: "all" } : deedOf(goal, options);

export const rewardOf = (
  reward: NamedReward,
  { artists, groups, themes }: MissionOptions,
): Prize => {
  switch (reward.kind) {
    case "theme_cards": {
      const { artist, grade, isPrism, quantity } = reward;
      const pool = {
        kind: "theme",
        theme: numberOf(themes, reward.theme),
        artist: artist === undefined ? null : numberOf(artists, artist),
      } as const;
      return { kind: "single_cards", pool, grade: GRADES[grade], isPrism, quantity };
    }
    case "album_pack": {
      const { pack, size, album } = reward;
      return { kind: "pack", pack, pool: { kind: "group", group: numberOf(groups, album) }, size };
    }
    default:
      return reward;
  }
};
