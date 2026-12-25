import type { EventSummary } from "@/lib/events";
import { $fetchEvents } from "@/lib/functions/events";
import { $fetchMissionOptions } from "@/lib/functions/missions";
import { $changeStarPass, $createStarPass, $fetchStarPass } from "@/lib/functions/passes";
import { suggestFor } from "@/lib/missions";
import { passShopPicture } from "@/lib/pictures";
import { uploadPicture } from "@/lib/uploads";
import type { PassGoal } from "@sslo/content/missions";
import type { Prize } from "@sslo/content/prizes";
import { type Read, saved } from "../page-tools";
import { type PassDescription, PICTURES } from "./event";
import { deedOf, rewardOf } from "./named";

/** Whether a reward belongs to another occasion, such as the cards of its theme. */
const isSpecial = (prize: Prize | null): boolean => {
  if (prize === null) return false;
  if (prize.kind === "background" || prize.kind === "profile_set") return true;
  return "pool" in prize && prize.pool.kind !== "regular";
};

const findPass = async (name: string) => {
  const found = (await $fetchEvents()).find(
    (event) => event.kind === "star_pass" && event.name === name,
  );
  return found && (await $fetchStarPass({ data: { code: found.code } }));
};

export const savePass = async (
  { name, help, like, levels, daily, weekly }: PassDescription,
  before: EventSummary | undefined,
  folder: string,
  read: Read,
) => {
  const base = await findPass(like);
  if (base == null) throw new Error(`the panel has no star pass called ${like}`);
  const known = before === undefined ? null : await $fetchStarPass({ data: { code: before.code } });
  const options = await $fetchMissionOptions();
  const paths = PICTURES.star_pass(folder);
  const banner = await uploadPicture("eventBanner", await read(paths.banner));
  const bestReward = await read(paths.preview);
  const preview = await uploadPicture("passPreview", bestReward);
  const address = URL.createObjectURL(bestReward);
  const shopPicture = await uploadPicture("shopPack", await passShopPicture(address));
  URL.revokeObjectURL(address);
  if (banner === null || preview === null) throw new Error("the game cannot show the pictures");

  const changed = new Map(levels.map((level) => [level.level, level]));
  const rewards = base.levels.map(({ points, free, premium }, index) => {
    const own = changed.get(index + 1);
    const level = {
      points,
      free: own?.free === undefined ? free : rewardOf(own.free, options),
      premium: own?.premium === undefined ? premium : rewardOf(own.premium, options),
      preview: own?.hasPreview === true ? preview : null,
    };
    if (
      (own?.free === undefined && isSpecial(free)) ||
      (own?.premium === undefined && isSpecial(premium))
    )
      throw new Error(`level ${index + 1} still has a special reward of ${like}`);
    return level;
  });

  /** Missions that say the same at the same place keep their numbers, which the progress of players belongs to. */
  const missionFor = (
    goal: PassGoal,
    points: number,
    old: { readonly code: number; readonly text: { readonly english: string } } | undefined,
  ) => {
    const task = suggestFor(goal, "pass", options);
    return {
      code: old?.text.english === task.text.english ? old.code : null,
      ...task,
      goal,
      points,
    };
  };
  const design = {
    name,
    help,
    banner,
    preview,
    shopPicture,
    levelPrice: base.levelPrice,
    premiumPrice: base.premiumPrice,
    levels: rewards,
    daily: base.daily.map((missions, weekday) =>
      missions.map(({ goal, points }, index) => {
        const own = index === missions.length - 1 ? daily[weekday] : undefined;
        return missionFor(
          own === undefined ? goal : deedOf(own, options),
          points,
          known?.daily[weekday]?.[index],
        );
      }),
    ),
    weekly: weekly.map((missions, week) =>
      missions.map(({ goal, points }, index) =>
        missionFor(deedOf(goal, options), points, known?.weekly[week]?.[index]),
      ),
    ),
  };
  saved(
    await (before === undefined
      ? $createStarPass({ data: design })
      : $changeStarPass({ data: { code: before.code, design } })),
    "the star pass",
  );
  console.info(`Star pass ${name.english}: ${design.levels.length} levels, ${weekly.length} weeks`);
};
