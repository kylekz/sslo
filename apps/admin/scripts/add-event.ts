/** Brings an event from custom/ into the admin panel, or up to date there. */
import { EventDescription, PICTURES } from "./add-event/event";
import { readDescription, REPOSITORY, runInPanel } from "./in-panel";

export const addEvent = async (
  folder: string,
  { isPublishing }: { readonly isPublishing: boolean },
): Promise<void> => {
  const event = await readDescription(
    { folder, file: "event/event.json" },
    EventDescription,
    ({ kind }) => Object.values(PICTURES[kind](folder)),
  );
  const options = { repository: REPOSITORY, folder, isPublishing };
  await runInPanel([
    `return import("/scripts/add-event/page.ts").then((page) => page.addEvent(${JSON.stringify(event)}, ${JSON.stringify(options)}));`,
  ]);
};
