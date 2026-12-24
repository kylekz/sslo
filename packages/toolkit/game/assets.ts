/**
 * Builds the files the game downloads from its CDN out of the dump of the original ones. In the folder GAME_FILES, or in
 * work/ if that is not set, it writes:
 *
 * cdn/tables        every data table in the format the client expects
 * cdn/index.json    path below the base URL -> file, as the server sees it
 * cdn/context.json  the `result` of Platform.checkAssetBundle
 * cdn/missing.json  addresses the tables lead to that the dump has no file for
 * catalog/          the same tables as plain JSON, for the server to read its rules from
 */
import { BOARDS, LEVELS } from "@sslo/beatmaps/chart";
import { decodeSeq } from "@sslo/beatmaps/seq";
import { Schema } from "effect";
import { existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { CORRECTIONS } from "./corrections.ts";
import { DUMP, OUTPUT, REPOSITORY } from "./folders.ts";
import {
  cdnPath,
  downloadsOf,
  encryptTable,
  findKey,
  isOnCdn,
  moveCdn,
  parseRows,
  type Row,
  type ShortName,
  TABLE_NAMES,
  TABLES,
} from "./tables.ts";

const CDN = join(OUTPUT, "cdn");
const CATALOG = join(OUTPUT, "catalog");
const FILES = join(DUMP, "files");

/** One failed download stops the game from starting, so files we lack get a stand-in. */
const STAND_INS = new Map([
  [".png", "blank.png"],
  [".jpg", "blank.png"],
  [".ogg", "silent.ogg"],
]);

type Tables = ReadonlyMap<ShortName, ReadonlyArray<Row>>;
/** Path on the CDN -> file on this computer. */
type Files = Map<string, string>;

const readTables = async (): Promise<Tables> => {
  const tables = new Map<ShortName, ReadonlyArray<Row>>();
  for (const name of TABLE_NAMES) {
    const file = Bun.file(join(DUMP, "tables", `${name}.json`));
    tables.set(TABLES[name], (await file.exists()) ? parseRows(await file.text()) : []);
  }
  for (const { table, correction } of CORRECTIONS)
    tables.set(table, correction(tables.get(table) ?? []));
  return tables;
};

/** Adds stand-ins to `files`, and finds the size of each download and the addresses we have nothing for. */
const resolveDownloads = async (tables: Tables, files: Files) => {
  const downloads = [...tables].flatMap(([table, rows]) => downloadsOf(table, rows));
  const missing = new Map<string, Set<string>>();
  const standIns: Files = new Map();
  for (const { category, url } of downloads) {
    const path = cdnPath(url);
    if (files.has(path)) continue;
    missing.set(category, (missing.get(category) ?? new Set()).add(url));
    const standIn = STAND_INS.get(extname(path).toLowerCase());
    if (standIn !== undefined && isOnCdn(url)) standIns.set(path, join(CDN, standIn));
  }
  for (const [path, file] of standIns) files.set(path, file);
  const sizes = new Map<string, number>();
  for (const { url } of downloads) {
    const file = files.get(cdnPath(url));
    if (file !== undefined && !sizes.has(url)) sizes.set(url, (await stat(file)).size);
  }
  return { sizes, missing };
};

const CHART_COLUMNS = {
  easy: { file: "seqEasy", count: "easyPatternCount" },
  normal: { file: "seqNormal", count: "normalPatternCount" },
  hard: { file: "seqHard", count: "hardPatternCount" },
};
/** The kind of chart -> the channels it draws as lanes. Notes on other channels are never shown. */
const LANES = new Map<number, ReadonlyArray<number>>(
  Object.values(BOARDS).map(({ type, lanes }) => [type, lanes]),
);
const SECONDS_AT = 8;

const readCharts = async (row: Row, files: Files) =>
  Promise.all(
    LEVELS.map(async (level) => {
      const { file, count } = CHART_COLUMNS[level];
      const path = files.get(cdnPath(Schema.decodeUnknownSync(Schema.String)(row[file])));
      if (path === undefined) throw new Error(`song ${row.code} has no beatmap for ${level}`);
      const bytes = await Bun.file(path).bytes();
      const { type, events } = decodeSeq(bytes);
      return {
        count,
        notes: events.filter(({ channel }) => LANES.get(type)?.includes(channel)).length,
        seconds: new DataView(bytes.buffer).getFloat64(SECONDS_AT, true),
      };
    }),
  );

/** Stars depend on the number of notes, and the songs that the fan build added have made-up numbers. */
const readSongs = async (rows: ReadonlyArray<Row>, files: Files) =>
  Promise.all(
    rows.map(async (row) => {
      const charts = await readCharts(row, files);
      return {
        row: { ...row, ...Object.fromEntries(charts.map(({ count, notes }) => [count, notes])) },
        // Lets the server refuse results that arrive sooner than the song could have been played
        length: { code: row.code, seconds: Math.min(...charts.map(({ seconds }) => seconds)) },
      };
    }),
  );

/** The rewards of each day as a list. The client's table has eight sets of columns. */
const attendanceRewards = (rows: ReadonlyArray<Row>) =>
  rows.map((row) => ({
    code: row.code,
    year: row.years,
    month: row.months,
    day: row.days,
    rewards: Array.from({ length: 8 }, (_, index) => ({
      icon: row[`icon${index + 1}`],
      quantity: row[`quantity${index + 1}`],
    })).filter(({ icon }) => icon !== null),
  }));

/** The rewards for keeping the game open. Their code is the number the client asks for. */
const playTimeRewards = ([row]: ReadonlyArray<Row>) =>
  Array.from({ length: 6 }, (_, index) => ({
    code: index + 1,
    minutes: row?.[`runningTime${index + 1}`],
    icon: row?.[`rewardIcon${index + 1}`],
    quantity: row?.[`rewardQuantity${index + 1}`],
  }));

/** Derived from the content, so the client downloads a table again exactly when it changed. */
const versionOf = (content: string): number => Bun.hash.crc32(content) & 0x7fffffff;

/** Writes the tables and the list of them that the game asks for, and adds them to `files`. */
const writeTables = async (
  tables: Tables,
  sizes: ReadonlyMap<string, number>,
  address: string,
  files: Files,
): Promise<void> => {
  const key = await findKey();
  const context = new Map([["CdnAddress", { file: `${address}/`, version: 1 }]]);
  const add = async (name: string, path: string, text: string, isZipped: boolean) => {
    const encrypted = encryptTable(key, moveCdn(text, address));
    await Bun.write(join(CDN, path), isZipped ? Bun.gzipSync(encrypted) : encrypted);
    files.set(`/${path}`, join(CDN, path));
    context.set(name, { file: `${address}/${path}`, version: versionOf(encrypted) });
  };
  // The only table the client reads without decompressing
  await add("AssetURLData", "tables/url2.json", JSON.stringify(Object.fromEntries(sizes)), false);
  for (const name of TABLE_NAMES) {
    const short = TABLES[name];
    await add(name, `tables/${short}.json.gz`, JSON.stringify(tables.get(short)), true);
  }

  // A first start looks for zip packs below this address. We offer none, so it downloads single files.
  context.set("AssetPackData", { file: `${address}/pack`, version: 1 });
  const noPack = join(CDN, "pack.json");
  await Bun.write(noPack, JSON.stringify({ PackFileCount: 0, PackFileSize: 0, UrlMap: {} }));
  for (const part of ["common", "en", "kr"]) files.set(`/pack/${part}/download.json`, noPack);

  const entries = Object.fromEntries(context);
  const result = { version: versionOf(JSON.stringify(entries)), context: entries };
  await Bun.write(join(CDN, "context.json"), JSON.stringify(result, undefined, 1));
};

/** The server always sees our own files in work/cdn, wherever this computer keeps them. */
const asServed = (file: string): string =>
  file.startsWith(CDN) ? join("work/cdn", relative(CDN, file)) : relative(REPOSITORY, file);

/** `address` is where the game will find the files, such as http://10.0.2.2:8080/cdn. */
export const buildAssets = async (address: string): Promise<void> => {
  if (!existsSync(DUMP))
    throw new Error("content/dump is missing. See the README for what goes in");
  await mkdir(CATALOG, { recursive: true });
  for (const standIn of new Set(STAND_INS.values()))
    await Bun.write(
      join(CDN, standIn),
      Bun.file(join(import.meta.dirname, "../stand-ins", standIn)),
    );

  const originals = await readTables();
  const files: Files = new Map();
  for await (const path of new Bun.Glob("**/*").scan(FILES))
    files.set(`/${path}`, join(FILES, path));
  const { sizes, missing } = await resolveDownloads(originals, files);
  const songs = await readSongs(originals.get("msd") ?? [], files);
  const tables = new Map(originals).set(
    "msd",
    songs.map(({ row }) => row),
  );
  await writeTables(tables, sizes, address, files);

  const index = [...files].toSorted(([one], [other]) => (one < other ? -1 : 1));
  const reports = {
    index: Object.fromEntries(index.map(([path, file]) => [path, asServed(file)])),
    missing: Object.fromEntries(
      [...missing].map(([category, urls]) => [category, [...urls].toSorted()]),
    ),
  };
  for (const [name, report] of Object.entries(reports))
    await Bun.write(join(CDN, `${name}.json`), JSON.stringify(report, undefined, 1));
  const catalog = {
    ...Object.fromEntries(tables),
    song_lengths: songs.map(({ length }) => length),
    attendance: attendanceRewards(tables.get("add") ?? []),
    play_time: playTimeRewards(tables.get("pta") ?? []),
  };
  for (const [name, rows] of Object.entries(catalog))
    await Bun.write(join(CATALOG, `${name}.json`), JSON.stringify(rows));
  const count = [...missing.values()].reduce((sum, { size }) => sum + size, 0);
  console.warn(
    `${tables.size} tables and ${files.size} files for ${address}. The dump lacks ${count} more, see cdn/missing.json`,
  );
};
