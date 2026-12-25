/** What the imports of albums and themes share. Runs inside a page of the admin panel. */
import { describeWaiting } from "@/lib/describe";
import { edgePictures, loadLetters, samplesOf } from "@/lib/edges";
import { formOf } from "@/lib/forms";
import { $fetchContent, $publish } from "@/lib/functions/content";
import { $createEdges, $fetchEdges, $putEdge } from "@/lib/functions/edges";
import { $fetchGroup, $fetchGroups } from "@/lib/functions/groups";
import { $fetchAdmin } from "@/lib/functions/session";
import { withPicture } from "@/lib/pictures";
import { REFUSALS } from "@/lib/refusals";
import type { ChangeResult } from "@/lib/server/forms.server";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { PICTURE_SIZES } from "@sslo/content/pictures";
import "@/styles/app.css";

export const saved = (result: ChangeResult, what: string) => {
  if (result !== "saved") throw new Error(`${what}: ${REFUSALS[result]}`);
};

/** Cards of another shape would be cut off, which is easier to see in a message than on the cards. */
export const checkCard = (photo: File, path: string) =>
  withPicture(photo, async ({ width, height }) => {
    const { largeCard } = PICTURE_SIZES;
    const difference = (width / height) * (largeCard.height / largeCard.width) - 1;
    if (Math.abs(difference) > 0.02)
      throw new Error(`${path} is ${width} × ${height}, but a card has the shape 226 : 318`);
  });

export const reader = (repository: string) => async (path: string) => {
  const response = await fetch(encodeURI(`/@fs${repository}/${path}`));
  // The development server answers with a page if there is no such file
  if (!response.ok || response.headers.get("content-type")?.includes("text/html") === true)
    throw new Error(`cannot read ${path}`);
  return new File([await response.blob()], path.split("/").at(-1) ?? path);
};
export type Read = ReturnType<typeof reader>;

export const checkDatabase = async () => {
  if ((await $fetchAdmin()) === null)
    throw new Error("the panel uses another database than this script. Check DATABASE_URL");
};

export const findGroup = async (name: string) => {
  const found = (await $fetchGroups()).find((group) => group.name === name);
  return found && (await $fetchGroup({ data: { code: found.code } }));
};
export type Group = NonNullable<Awaited<ReturnType<typeof findGroup>>>;

/** Returns the number of the card edges, which have the name of the theme. */
export const saveEdges = async (name: string, path: string, read: Read): Promise<number> => {
  const known = await $fetchEdges();
  const letters = await loadLetters(samplesOf(known));
  const drawn = await withPicture(await read(path), async (border) =>
    Promise.all(
      GRADE_LETTERS.map(
        async (grade) => [grade, await edgePictures(border, grade, letters)] as const,
      ),
    ),
  );
  const before = known.find((edges) => edges.name === name);
  if (before !== undefined) {
    for (const [grade, pictures] of drawn)
      saved(
        await $putEdge({ data: formOf({ code: `${before.code}`, grade, ...pictures }) }),
        "the card edges",
      );
    return before.code;
  }
  const data = formOf({ name, ...Object.fromEntries(drawn) });
  saved(await $createEdges({ data }), "the card edges");
  const made = (await $fetchEdges()).find((edges) => edges.name === name);
  if (made === undefined) throw new Error("the new card edges are missing");
  return made.code;
};

/** Says what would keep it out of the next publication, and publishes it if nothing does. */
export const finish = async (names: ReadonlyArray<string>, isPublishing: boolean) => {
  const { waiting, version } = await $fetchContent();
  const titles = new Set(names);
  const problems = waiting.filter((item) => titles.has("group" in item ? item.group : item.name));
  for (const { title, reason } of problems.map(describeWaiting))
    console.info(`Not ready yet: ${title}. ${reason}`);
  if (!isPublishing) return;
  if (problems.length > 0) throw new Error("not published, because something is not ready");
  saved(await $publish({ data: { version } }), "publishing");
  console.info("Published. The game gets it when it is opened the next time.");
};
