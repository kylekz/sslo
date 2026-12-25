/** Runs inside a page of the admin panel, as add-album/page.ts does. */
import { formOf } from "@/lib/forms";
import { $fetchContent } from "@/lib/functions/content";
import {
  $addEvent,
  $changeEvent,
  $createEvent,
  $fetchEvents,
  $moveEvent,
} from "@/lib/functions/events";
import { $fetchThemes } from "@/lib/functions/themes";
import { eventPictures, newsPicture } from "@/lib/pictures";
import { uploadNews } from "@/lib/uploads";
import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import { isRunOf } from "@sslo/content/events";
import type { BoxOption } from "@sslo/content/prizes";
import { checkDatabase, finish, type Read, reader, saved } from "../page-tools";
import { type CollectingDescription, picturesOf } from "./event";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
};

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

const findEvent = async (name: string) =>
  (await $fetchEvents()).find((event) => event.kind === "collecting" && event.name === name);

/** Returns the event as the panel lists it. */
const saveEvent = async (
  { name, item, description, help, theme: themeName }: CollectingDescription,
  folder: string,
  read: Read,
) => {
  const theme = (await $fetchThemes())
    .flatMap(({ themes }) => themes)
    .find((one) => one.name === themeName);
  if (theme === undefined) throw new Error(`add the theme ${themeName} first`);

  const paths = picturesOf(folder);
  const form = {
    design: JSON.stringify({ name, item, description, help, ...boxesWith(theme.code) }),
    itemPicture: await eventPictures.itemPicture(await read(paths.itemPicture)),
    background: await eventPictures.background(await read(paths.background)),
    banner: await eventPictures.banner(await read(paths.banner)),
  };
  const before = await findEvent(name.english);
  if (before === undefined) await $createEvent({ data: formOf(form) });
  else
    saved(await $changeEvent({ data: formOf({ code: `${before.code}`, ...form }) }), "the event");
  const made = await findEvent(name.english);
  if (made?.kind !== "collecting") throw new Error("the new event is missing");
  return made;
};

/** Another start is another run, in which players begin with nothing. */
const schedule = async (
  event: Awaited<ReturnType<typeof saveEvent>>,
  { times }: CollectingDescription,
) => {
  const { draft } = await $fetchContent();
  const planned = draft.events.find(
    (run) => isRunOf(run, event) && run.startsAt === times.startsAt,
  );
  if (planned !== undefined) {
    if (planned.endsAt !== times.endsAt)
      saved(await $moveEvent({ data: { id: planned.id, times } }), "the schedule");
    return;
  }
  const news = await uploadNews(await newsPicture(event.name, event.banner));
  if (news === undefined) throw new Error("the game cannot show the banner for the lobby");
  const banner = { name: event.name, ...news };
  saved(
    await $addEvent({ data: { kind: "collecting", event: event.code, times, banner } }),
    "the schedule",
  );
};

export const addEvent = async (
  event: CollectingDescription,
  { repository, folder, isPublishing }: Options,
) => {
  await checkDatabase();
  const made = await saveEvent(event, folder, reader(repository));
  console.info(`Event ${made.name}: players collect ${made.item}, with cards of ${event.theme}`);
  await schedule(made, event);
  const [startsAt, endsAt] = [event.times.startsAt, event.times.endsAt].map((time) =>
    time.replace("T", " "),
  );
  console.info(`On from ${startsAt} until ${endsAt}, in Korea, with a banner in the lobby`);
  await finish([made.name], isPublishing);
};
