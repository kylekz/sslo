/** Unpacks the Android game in content/ into work/app, and writes .env if there is none. */
import { chmod, mkdir, readdir, rename, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { APP, REPOSITORY } from "./folders.ts";
import { extractAndroidGame } from "./packages.ts";
import { withZip } from "./zip.ts";

const DATA = "assets/bin/Data/";
const CODE = "lib/arm64-v8a/";
const SETTINGS = join(REPOSITORY, ".env");

const unpackGame = async (): Promise<void> => {
  const unsorted = `${APP}.part`;
  await rm(unsorted, { recursive: true, force: true });
  const game = await extractAndroidGame(unsorted);
  console.warn(`The Android game is ${relative(REPOSITORY, game)}`);
  await rm(APP, { recursive: true, force: true });
  await mkdir(APP, { recursive: true });
  await rename(join(unsorted, "0"), join(APP, "packages"));
  await rm(unsorted, { recursive: true });
  for (const name of await readdir(join(APP, "packages"))) {
    const path = join(APP, "packages", name);
    const files = await withZip(path, async (zip) => [...zip.keys()]);
    const archive = new Bun.Archive(Bun.file(path));
    if (files.some((file) => file.startsWith(DATA))) await archive.extract(join(APP, "base"));
    if (files.some((file) => file.startsWith(CODE))) await archive.extract(join(APP, "arm64"));
  }
};

/** The game encrypts its requests with the first of the 32-character keys in this library. */
const writeSettings = async (): Promise<void> => {
  const library = Bun.file(join(APP, "arm64", CODE, "libssnative.so"));
  if (!(await library.exists()))
    throw new Error("The Android game has no code for arm64 phones. Get the version for arm64-v8a");
  const text = Buffer.from(await library.arrayBuffer()).toString("latin1");
  const [key] = /(?<![!-~])[!-~]{32}(?=\0)/.exec(text) ?? [];
  if (key === undefined) throw new Error("There is no key in libssnative.so");
  if (await Bun.file(SETTINGS).exists()) {
    console.warn(".env already exists, so it was left alone");
    return;
  }
  const template = await Bun.file(`${SETTINGS}.example`).text();
  await Bun.write(
    SETTINGS,
    template.replace("SSLO_AES_KEY=", () => `SSLO_AES_KEY=${key}`),
  );
  await chmod(SETTINGS, 0o600);
  console.warn("Wrote .env");
};

export const unpack = async (): Promise<void> => {
  await unpackGame();
  await writeSettings();
};
