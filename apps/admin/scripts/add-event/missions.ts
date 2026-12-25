import type { EventSummary } from "@/lib/events";
import {
  $changeMissionEvent,
  $createMissionEvent,
  $fetchMissionEvent,
  $fetchMissionOptions,
} from "@/lib/functions/missions";
import { suggestFor } from "@/lib/missions";
import { type UploadedKind, uploadPicture } from "@/lib/uploads";
import { type Read, saved } from "../page-tools";
import { type MissionsDescription, PICTURES } from "./event";
import { goalOf, rewardOf } from "./named";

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
