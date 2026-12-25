/** Runs inside a page of the admin panel, as add-album/page.ts does. */
import { bannerOf, type EventSummary } from "@/lib/events";
import { $fetchContent } from "@/lib/functions/content";
import { $addEvent, $fetchEvents, $moveEvent } from "@/lib/functions/events";
import { newsPicture } from "@/lib/pictures";
import { uploadNews } from "@/lib/uploads";
import { isRunOf } from "@sslo/content/events";
import { checkDatabase, finish, reader, saved } from "../page-tools";
import { saveCollecting } from "./collecting";
import type { EventDescription } from "./event";
import { saveMissions } from "./missions";
import { savePass } from "./pass";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
};

const findEvent = async ({ kind, name }: EventDescription) =>
  (await $fetchEvents()).find((event) => event.kind === kind && event.name === name.english);

/** Another start is another run, in which players begin with nothing. */
const schedule = async (event: EventSummary, { times }: EventDescription) => {
  const { draft } = await $fetchContent();
  const planned = draft.events.find(
    (run) => isRunOf(run, event) && run.startsAt === times.startsAt,
  );
  if (planned !== undefined) {
    if (planned.endsAt !== times.endsAt)
      saved(await $moveEvent({ data: { id: planned.id, times } }), "the schedule");
    return;
  }
  const news = await uploadNews(await newsPicture(event.name, bannerOf(event)));
  if (news === undefined) throw new Error("the game cannot show the banner for the lobby");
  const banner = { name: event.name, ...news };
  saved(
    await $addEvent({ data: { kind: event.kind, event: event.code, times, banner } }),
    "the schedule",
  );
};

export const addEvent = async (
  event: EventDescription,
  { repository, folder, isPublishing }: Options,
) => {
  await checkDatabase();
  const read = reader(repository);
  const before = await findEvent(event);
  switch (event.kind) {
    case "collecting":
      await saveCollecting(event, before, folder, read);
      break;
    case "missions":
      await saveMissions(event, before, folder, read);
      break;
    case "star_pass":
      await savePass(event, before, folder, read);
  }
  const made = await findEvent(event);
  if (made === undefined) throw new Error("the new event is missing");
  await schedule(made, event);
  const [startsAt, endsAt] = [event.times.startsAt, event.times.endsAt].map((time) =>
    time.replace("T", " "),
  );
  console.info(`On from ${startsAt} until ${endsAt}, in Korea, with a banner in the lobby`);
  await finish([made.name], isPublishing);
};
