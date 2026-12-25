/** Brings a collecting event from custom/ into the admin panel, or up to date there. */
import { CollectingDescription, picturesOf } from "./add-event/event";
import { readDescription, REPOSITORY, runInPanel } from "./in-panel";

export const addEvent = async (
  folder: string,
  { isPublishing }: { readonly isPublishing: boolean },
): Promise<void> => {
  const event = await readDescription(
    { folder, file: "event/event.json" },
    CollectingDescription,
    () => Object.values(picturesOf(folder)),
  );
  const options = { repository: REPOSITORY, folder, isPublishing };
  await runInPanel([
    `return import("/scripts/add-event/page.ts").then((page) => page.addEvent(${JSON.stringify(event)}, ${JSON.stringify(options)}));`,
  ]);
};
