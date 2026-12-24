/** Finds the original games in content/ by what is in them, so their files can have any name. */
import { mkdir, readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { CONTENT } from "./folders.ts";
import { readEntry, saveEntry, withZip } from "./zip.ts";

const VERSION = "3.12.4";
export const BOOT_CONFIG = "assets/bin/Data/boot.config";
/** Only 3.12.4 has it. */
export const BUILD_DATE = "buildDate=638451425768180790";
export const IPHONE_APP = "Payload/SuperStarLOONA.app/";

/** A single package, or one of the archives that websites and Android itself use for games in several packages. */
const ANDROID_ENDINGS = [".apk", ".apkm", ".apks", ".xapk"];
const ENCRYPTION_INFO = 0x2c;

const candidates = async (endings: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
  const names = await readdir(CONTENT).catch(() => []);
  return names
    .filter((name) => endings.includes(extname(name).toLowerCase()))
    .toSorted()
    .map((name) => join(CONTENT, name));
};

const onlyOne = (kind: string, found: ReadonlyArray<string>, notes: ReadonlyArray<string> = []) => {
  const [file, another] = found;
  if (file !== undefined && another === undefined) return file;
  const names = found.map((path) => basename(path)).join(", ") || "none";
  throw new Error(
    [
      `content/ needs exactly one ${kind} of SuperStar LOONA ${VERSION}. Found: ${names}.`,
      ...notes,
    ].join(" "),
  );
};

/** Whether this package has the game's data. The other packages of a split game do not. */
export const isGame = (path: string): Promise<boolean> =>
  withZip(
    path,
    async (zip) => zip.has(BOOT_CONFIG) && (await readEntry(zip, BOOT_CONFIG)).includes(BUILD_DATE),
  );

const packagesIn = (path: string): Promise<ReadonlyArray<string>> =>
  withZip(path, async (zip) => [...zip.keys()].filter((name) => name.endsWith(".apk")));

/** Copies the packages of the Android game into a folder. */
export const extractAndroidGame = async (folder: string): Promise<string> => {
  await mkdir(folder, { recursive: true });
  const found: Array<string> = [];
  for (const file of await candidates(ANDROID_ENDINGS)) {
    const target = join(folder, `${found.length}`);
    await mkdir(target);
    if (await isGame(file)) {
      await Bun.write(join(target, "base.apk"), Bun.file(file));
      found.push(file);
      continue;
    }
    const names = await packagesIn(file);
    const packages = names.map((name) => ({ name, path: join(target, basename(name)) }));
    await withZip(file, async (zip) => {
      for (const { name, path } of packages) await saveEntry(zip, name, path);
    });
    const games = await Promise.all(packages.map(({ path }) => isGame(path)));
    if (games.includes(true)) found.push(file);
    else await Bun.$`rm -r ${target}`;
  }
  return onlyOne("Android package", found);
};

const isEncrypted = (program: Buffer): boolean => {
  let position = 32;
  for (let left = program.readUInt32LE(16); left > 0; left--) {
    if (program.readUInt32LE(position) === ENCRYPTION_INFO)
      return program.readUInt32LE(position + 16) !== 0;
    position += program.readUInt32LE(position + 4);
  }
  return false;
};

const versionOf = async (properties: Buffer): Promise<string> =>
  (
    await Bun.$`plutil -extract CFBundleShortVersionString raw - < ${properties}`.quiet().text()
  ).trim();

export const findIphoneGame = async (): Promise<string> => {
  const files = await candidates([".ipa"]);
  const found = await Promise.all(
    files.map((path) =>
      withZip(path, async (zip) => {
        if (!zip.has(`${IPHONE_APP}Info.plist`)) return "another app";
        if ((await versionOf(await readEntry(zip, `${IPHONE_APP}Info.plist`))) !== VERSION)
          return "another version";
        return isEncrypted(await readEntry(zip, `${IPHONE_APP}SuperStarLOONA`))
          ? "encrypted"
          : "ready";
      }),
    ),
  );
  return onlyOne(
    "decrypted iPhone app",
    files.filter((_, index) => found[index] === "ready"),
    files.flatMap((path, index) =>
      found[index] === "encrypted"
        ? [`${basename(path)} is still encrypted, as Apple delivers it. See the README.`]
        : [],
    ),
  );
};
