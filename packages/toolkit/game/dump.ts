/**
 * Makes content/dump out of a fan-made build that carries the game's downloads. The build is only read, never installed.
 *
 * It holds the downloads as two archives: the cache of a phone, in which the client renamed every file, and files its
 * makers collected. docs/asset-tables.md describes the dump, for those who have another source.
 */
import { Schema } from "effect";
import { existsSync } from "node:fs";
import { link, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { CONTENT, DUMP } from "./folders.ts";
import {
  cdnPath,
  decryptTable,
  downloadsOf,
  findKey,
  LIVE_THEME,
  parseRows,
  TABLE_NAMES,
  type TableName,
  TABLES,
} from "./tables.ts";
import { saveEntry, withZip } from "./zip.ts";

const ARCHIVES = { bundle: "assets/ss/server_bundle.zip", cache: "assets/ss/asiudgasg.zip" };

const Context = Schema.fromJsonString(
  Schema.Struct({
    context: Schema.Record(Schema.String, Schema.Struct({ file: Schema.String })),
  }),
);
/** The address of a download -> its name in the cache. */
const Addresses = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

const readText = async (path: string): Promise<string> => Bun.file(path).text();

const filesIn = async (folder: string): Promise<ReadonlyArray<string>> =>
  Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: folder, dot: true }));

const readBuild = async (folder: string) => {
  const key = await findKey();
  const caches = [join(folder, "cache/asiudgasg"), join(folder, "bundle/asiudgasg")];
  const tableCache = join(folder, "cache/asiudgasg/sdisgkdc");
  const master = join(folder, "bundle/master");

  const readCached = async (path: string) =>
    decryptTable(key, Buffer.from(Bun.gunzipSync(await Bun.file(path).bytes())).toString());

  /** Prefers what the CDN last served, then the client's cache, then the fan build's own copy. */
  const readTable = async (name: TableName, served: string | undefined) => {
    const short = TABLES[name];
    const places = [
      ...(served === undefined ? [] : [join(folder, "cache/data", served)]),
      join(tableCache, `${short}.bin`),
    ];
    for (const path of places.filter((place) => existsSync(place))) {
      const [first, second] = await Bun.file(path).bytes();
      // The fan build's edited amt.bin and emt.bin are not in the client's format
      if (first === 0x1f && second === 0x8b) return readCached(path);
    }
    const own = join(master, `${short}.json`);
    return existsSync(own) ? readText(own) : undefined;
  };

  const { context } = Schema.decodeUnknownSync(Context)(await readText(join(tableCache, "a.json")));
  const tables = new Map<TableName, string>();
  for (const name of TABLE_NAMES) {
    const served = context[name]?.file;
    const table = await readTable(name, served === undefined ? undefined : basename(served));
    if (table === undefined) continue;
    // The only copy is the fan build's, which names this column differently from the client
    const isRenamed = name === "MajorGroupData";
    tables.set(name, isRenamed ? table.replaceAll('"localeName"', '"integrateLocale"') : table);
  }

  const findCached = (name: string) =>
    caches.map((cache) => join(cache, name)).find((path) => existsSync(path));

  /** Path on the CDN -> file in the build. */
  const files = new Map<string, string>();
  const recorded = await Promise.all([
    readText(join(folder, "bundle/static/meta/asset_pack.json")),
    readText(join(master, "url_shared_map.json")),
    readCached(join(tableCache, "url_shared_map.bin")),
  ]);
  const addresses = new Map(
    recorded.flatMap((text) => Object.entries(Schema.decodeUnknownSync(Addresses)(text))),
  );
  // Sorting puts the newest ?v= of a path last, so it wins
  for (const [url, name] of [...addresses].toSorted(([one], [other]) => (one < other ? -1 : 1))) {
    const file = findCached(name);
    if (file !== undefined) files.set(cdnPath(url), file);
  }
  const resources = join(folder, "bundle/resources");
  for (const path of await filesIn(resources))
    files.set(`/resources/${path}`, join(resources, path));
  // The rest was not recorded, but the client names cached files after the row that they belong to
  for (const [name, table] of tables)
    for (const { url, cacheName } of downloadsOf(TABLES[name], parseRows(table))) {
      const file = cacheName === undefined ? undefined : findCached(cacheName);
      if (file !== undefined && !files.has(cdnPath(url))) files.set(cdnPath(url), file);
    }
  return { tables, files };
};

const save = async (file: string, target: string): Promise<void> => {
  await mkdir(dirname(target), { recursive: true });
  // The client stores live theme images reversed, but downloads them the right way round
  if (file.includes(LIVE_THEME)) await Bun.write(target, (await Bun.file(file).bytes()).reverse());
  // Not a copy, because some files have several addresses
  else await link(file, target);
};

export const makeDump = async (build: string): Promise<void> => {
  if (existsSync(DUMP))
    throw new Error("content/dump already exists. Move it away to make a new one");
  const folder = await mkdtemp(join(CONTENT, ".dump-"));
  try {
    await withZip(build, async (zip) => {
      for (const [name, entry] of Object.entries(ARCHIVES)) {
        if (!zip.has(entry))
          throw new Error(`${basename(build)} has no ${entry}, so the downloads are not in there`);
        const archive = join(folder, `${name}.zip`);
        await saveEntry(zip, entry, archive);
        await new Bun.Archive(Bun.file(archive)).extract(join(folder, name));
        await rm(archive);
      }
    });
    const { tables, files } = await readBuild(folder);
    // Under another name until it is complete
    const unfinished = join(folder, "dump");
    for (const [name, table] of tables)
      await Bun.write(join(unfinished, "tables", `${name}.json`), table);
    for (const [path, file] of files) await save(file, join(unfinished, "files", path));
    await rename(unfinished, DUMP);
    console.warn(`content/dump has ${tables.size} tables and ${files.size} files`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};
