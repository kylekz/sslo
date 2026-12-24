/**
 * Exports the border of an album in custom/ and shows it on cards. The page it opens draws with the code of the admin panel, so cards look like they will after the upload.
 */
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { edgePath } from "@sslo/content/pictures";
import { Schema } from "effect";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { CHROME } from "./chrome";
import page from "./preview-border/page.html";
import type { Setup } from "./preview-border/setup";

const REPOSITORY = join(import.meta.dir, "../../..");
const CUSTOM = join(REPOSITORY, "custom");
const PATIENCE = 60_000;

const readWork = async <A, I>(path: string, schema: Schema.Codec<A, I>) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    await Bun.file(join(REPOSITORY, "work", path)).text(),
  );

const EdgesRow = Schema.Struct({
  code: Schema.Int,
  gradeC: Schema.String,
  gradeB: Schema.String,
  gradeA: Schema.String,
  gradeS: Schema.String,
  gradeR: Schema.String,
});
export const previewBorder = async (folder: string): Promise<void> => {
  if (!existsSync(join(CUSTOM, folder, "border")))
    throw new Error(`There is no folder custom/${folder}/border`);
  const design = join(CUSTOM, folder, "border/border.html");
  const border = join(CUSTOM, folder, "border/border.png");

  if (existsSync(design)) {
    // Graphics cards draw the edges slightly differently, so the picture is made without one
    const { success } = Bun.spawnSync([
      CHROME,
      "--headless",
      "--disable-gpu",
      "--hide-scrollbars",
      "--window-size=270,360",
      "--force-device-scale-factor=4",
      "--default-background-color=00000000",
      `--screenshot=${border}`,
      `file://${design}`,
    ]);
    if (!success) throw new Error("Chrome could not export the border");
    console.info(`Exported ${border}`);
  }

  const files = await readWork("cdn/index.json", Schema.Record(Schema.String, Schema.String));
  const originals = await readWork("catalog/ttd.json", Schema.Array(EdgesRow));

  const addressOf = (url: string) =>
    `/game${edgePath(new URL(url).pathname.replace(/^\/cdn/, ""), "Large")}`;

  const cardsIn = (pattern: string) => [
    ...new Bun.Glob(pattern).scanSync({ cwd: CUSTOM, absolute: true }),
  ];
  const own = cardsIn(`${folder}/*/card.jpg`);
  // A border can come before the photos of its album
  const available = (own.length > 0 ? own : cardsIn("*/*/card.jpg")).toSorted();
  // One for each grade, so that an album with few members still shows all of them
  const photos = GRADE_LETTERS.flatMap((_, index) => available[index % available.length] ?? []);

  const setup = {
    edges: originals.map(({ code, gradeC, gradeB, gradeA, gradeS, gradeR }) => ({
      code,
      pictures: [
        { grade: "C", picture: addressOf(gradeC) },
        { grade: "B", picture: addressOf(gradeB) },
        { grade: "A", picture: addressOf(gradeA) },
        { grade: "S", picture: addressOf(gradeS) },
        { grade: "R", picture: addressOf(gradeR) },
      ],
    })),
    photos: photos.map((file, index) => ({
      name: basename(dirname(file)),
      picture: `/photos/${index}`,
    })),
  } satisfies typeof Setup.Type;

  const { promise: preview, resolve, reject } = Promise.withResolvers<Uint8Array>();
  const missing = () => new Response("there is no such picture", { status: 404 });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    development: false,
    routes: {
      "/": page,
      "/setup": Response.json(setup),
      "/border.png": () => new Response(Bun.file(border)),
      "/photos/:index": ({ params }) => {
        const file = photos[Number(params.index)];
        return file === undefined ? missing() : new Response(Bun.file(file));
      },
      "/game/*": ({ url }) => {
        const file = files[decodeURI(new URL(url).pathname).slice("/game".length)];
        return file === undefined ? missing() : new Response(Bun.file(join(REPOSITORY, file)));
      },
      "/preview": {
        POST: async (request) => {
          resolve(await request.bytes());
          return new Response();
        },
      },
      "/warning": {
        POST: async (request) => {
          console.warn(await request.text());
          return new Response();
        },
      },
      "/failure": {
        POST: async (request) => {
          reject(new Error(await request.text()));
          return new Response();
        },
      },
    },
  });

  const profile = mkdtempSync(join(tmpdir(), "preview-border-"));
  const chrome = Bun.spawn(
    [
      CHROME,
      "--headless",
      "--no-first-run",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      server.url.href,
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  const timer = setTimeout(() => reject(new Error("Chrome did not finish in time")), PATIENCE);
  try {
    // It shows pictures of the game, so it stays out of the repository
    const result = join(tmpdir(), `${folder}-border-preview.png`);
    await Bun.write(result, await preview);
    console.info(`Preview: ${result}`);
  } finally {
    clearTimeout(timer);
    chrome.kill();
    await chrome.exited;
    await server.stop(true);
    rmSync(profile, { recursive: true, force: true });
  }
};
