import type { EventSummary } from "@/lib/events";
import { formOf } from "@/lib/forms";
import { $changeEvent, $createEvent } from "@/lib/functions/events";
import { $fetchThemes } from "@/lib/functions/themes";
import { eventPictures } from "@/lib/pictures";
import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import type { BoxOption } from "@sslo/content/prizes";
import { type Read, saved } from "../page-tools";
import { type CollectingDescription, PICTURES } from "./event";

/** The original boxes, but their limited cards and their single A cards are from the theme of the event. */
const boxesWith = (theme: number) => {
  const pool = { kind: "theme", theme, artist: null } as const;
  const change = (option: BoxOption): BoxOption => {
    const { weight, prize } = option;
    if (prize.kind !== "pack" && prize.kind !== "single_cards") return option;
    if (prize.pool.kind === "limited") return { weight, prize: { ...prize, pool } };
    return prize.kind === "single_cards" && prize.grade === 2
      ? { weight, prize: { ...prize, pool } }
      : option;
  };
  const { normal, premium } = ORIGINAL_BOXES;
  return {
    normalBox: { ...normal, contents: normal.contents.map(change) },
    premiumBox: { ...premium, contents: premium.contents.map(change) },
  };
};

export const saveCollecting = async (
  { name, item, description, help, theme: themeName }: CollectingDescription,
  before: EventSummary | undefined,
  folder: string,
  read: Read,
) => {
  const theme = (await $fetchThemes())
    .flatMap(({ themes }) => themes)
    .find((one) => one.name === themeName);
  if (theme === undefined) throw new Error(`add the theme ${themeName} first`);

  const paths = PICTURES.collecting(folder);
  const form = {
    design: JSON.stringify({ name, item, description, help, ...boxesWith(theme.code) }),
    itemPicture: await eventPictures.itemPicture(await read(paths.itemPicture)),
    background: await eventPictures.background(await read(paths.background)),
    banner: await eventPictures.banner(await read(paths.banner)),
  };
  if (before === undefined) await $createEvent({ data: formOf(form) });
  else
    saved(await $changeEvent({ data: formOf({ code: `${before.code}`, ...form }) }), "the event");
  console.info(`Event ${name.english}: players collect ${item.english} for cards of ${themeName}`);
};
