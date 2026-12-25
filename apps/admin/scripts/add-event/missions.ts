import type { EventSummary } from "@/lib/events";
import {
  $changeMissionEvent,
  $createMissionEvent,
  $fetchMissionEvent,
  $fetchMissionOptions,
} from "@/lib/functions/missions";
import { type MissionOptions, suggestFor } from "@/lib/missions";
import { type UploadedKind, uploadPicture } from "@/lib/uploads";
import type { EventGoal, SongScope } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import type { Prize } from "@sslo/content/prizes";
import { type Read, saved } from "../page-tools";
import { type MissionsDescription, type NamedGoal, type NamedReward, PICTURES } from "./event";

const DIFFICULTIES = { easy: 0, normal: 1, hard: 2 } as const;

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

const goalOf = (goal: NamedGoal, { songs, groups, themes }: MissionOptions): EventGoal => {
  switch (goal.kind) {
    case "songs": {
      const { song, album, difficulty, isWithoutMiss, isFullCombo = false, count } = goal;
      const scope = (): SongScope => {
        if (song !== undefined) return { kind: "song", song: numberOf(songs, song) };
        return album === undefined
          ? { kind: "any" }
          : { kind: "group", group: numberOf(groups, album) };
      };
      return {
        ...NEW_GOALS.songs,
        songs: scope(),
        difficulty: difficulty === undefined ? null : DIFFICULTIES[difficulty],
        maxMisses: isWithoutMiss === true ? 0 : null,
        isFullCombo,
        count,
      };
    }
    case "cards": {
      const theme = numberOf(themes, goal.theme);
      return {
        ...NEW_GOALS.cards,
        cards: { kind: "theme", theme, member: null },
        count: goal.count,
      };
    }
    case "power_ups":
      return {
        ...NEW_GOALS.power_ups,
        group: numberOf(groups, goal.album),
        isSuccess: true,
        count: goal.count,
      };
    case "all":
      return { kind: "missions", of: goal.of, count: "all" };
  }
};

const GRADES = { C: 0, B: 1, A: 2, S: 3, R: 4 } as const;

const rewardOf = (reward: NamedReward, { themes }: MissionOptions): Prize => {
  if (reward.kind !== "theme_cards") return reward;
  const { grade, isPrism, quantity } = reward;
  const pool = { kind: "theme", theme: numberOf(themes, reward.theme), artist: null } as const;
  return { kind: "single_cards", pool, grade: GRADES[grade], isPrism, quantity };
};

export const saveMissions = async (
  { name, help, footerTitle, tabs }: MissionsDescription,
  before: EventSummary | undefined,
  folder: string,
  read: Read,
) => {
  const upload = async (kind: UploadedKind, path: string) => {
    const picture = await uploadPicture(kind, await read(path));
    if (picture === null) throw new Error(`the game cannot show ${path}`);
    return picture;
  };
  const paths = PICTURES.missions(folder);
  const background = await upload("eventTab", paths.tab);
  const options = await $fetchMissionOptions();
  // Missions that say the same at the same place keep their numbers, which the progress of players belongs to
  const known =
    before === undefined ? null : await $fetchMissionEvent({ data: { code: before.code } });
  const design = {
    name,
    help,
    footerTitle,
    banner: await upload("eventBanner", paths.banner),
    footer: await upload("eventBanner", paths.footer),
    backdrop: await upload("eventBackdrop", paths.backdrop),
    tabs: tabs.map(({ title, description, missions }, place) => ({
      title,
      description,
      background,
      missions: missions.map((mission, index) => {
        const goal = goalOf(mission.goal, options);
        const task = suggestFor(goal, "event", options);
        const old = known?.tabs[place]?.missions[index];
        return {
          code: old?.text.english === task.text.english ? old.code : null,
          ...task,
          goal,
          reward: rewardOf(mission.reward, options),
        };
      }),
    })),
  };
  saved(
    await (before === undefined
      ? $createMissionEvent({ data: design })
      : $changeMissionEvent({ data: { code: before.code, design } })),
    "the event",
  );
  const count = design.tabs.flatMap(({ missions }) => missions).length;
  console.info(`Event ${name.english}: ${count} missions in ${tabs.length} tabs`);
};
