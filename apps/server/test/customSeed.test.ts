import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { FIRST_NEW_CODE, FIRST_NEW_EDGES, SONG_CODES } from "@sslo/content/catalog";
import { FIRST_NEW_MISSION } from "@sslo/content/missions";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { anotherDatabase } from "@sslo/database/testing";
import type { Seed } from "@sslo/database/types";
import { getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { Effect, Layer } from "effect";
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { expect } from "vitest";
import { AppConfig } from "../src/AppConfig.ts";
import { type CustomSeed, readCustomSeed } from "../src/seed/customSeed.ts";
import { fillDatabase } from "../src/seed/fillDatabase.ts";
import { CONTENT_TABLES } from "../src/seed/kinds.ts";
import { readRows } from "../src/seed/rows.ts";
import { uploadsOf } from "../src/seed/uploads.ts";
import { ConfigTest } from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");

/** The real files instead of made-up ones. */
const Repository = Layer.effect(
  AppConfig,
  Effect.map(AppConfig, (config) => AppConfig.of({ ...config, contentRoot: REPOSITORY })),
).pipe(Layer.provide(ConfigTest), Layer.merge(Layer.mergeAll(BunCrypto.layer, BunServices.layer)));

/** Lower numbers are from the original game, which is not in git. */
const FIRST_OF_OURS = new Map([
  ["artists", 13],
  ["card_edges", FIRST_NEW_EDGES],
  ["songs", SONG_CODES.first],
]);

const addedIn = ({ changes }: CustomSeed, table: string) => changes.get(table)?.added ?? [];
const namesIn = (seed: CustomSeed, table: string) =>
  Object.fromEntries(addedIn(seed, table).map(({ code, name }) => [Number(code), name]));

/** What rows of a table refer to that is neither in the seed nor from the original game. */
const findLooseEnds = (seed: CustomSeed, table: PgTable): ReadonlyArray<string> => {
  const name = getTableName(table);
  const { added = [], changed = [] } = seed.changes.get(name) ?? {};
  return getTableConfig(table).foreignKeys.flatMap(({ reference }) => {
    const { columns, foreignTable, foreignColumns } = reference();
    const [column, key] = [columns[0]?.name ?? "", foreignColumns[0]?.name ?? ""];
    const parent = getTableName(foreignTable);
    const known = new Set(addedIn(seed, parent).map((row) => row[key]));
    const gone = new Set(seed.changes.get(parent)?.removed.map((row) => row[key]));
    return [...added, ...changed].flatMap((row) => {
      const value = row[column];
      const isOriginal = Number(value) < (FIRST_OF_OURS.get(parent) ?? FIRST_NEW_CODE);
      const isThere = isOriginal ? !gone.has(value) : known.has(value);
      return value == null || isThere ? [] : [`${name}.${column} ${JSON.stringify(value)}`];
    });
  });
};

const THEMES = {
  50001: "Birth",
  50002: "BURN",
  50003: "Icarus",
  50004: "Version Up",
  50005: "K",
  50006: "Savior",
  50007: "Can You Entertain?",
  50008: "Ring of Chaos",
  50009: "Pressure",
};

const SONGS = {
  30001: "Hitchhiker's Guide to the Galaxy",
  30002: "Pixel Memory",
  30003: "Birth",
  30004: "BURN",
  30005: "Icarus",
  30006: "Goddess",
  30007: "Air Force One",
  30008: "Algorithm",
  30009: "sAvioR",
  30010: "Can You Entertain?",
  30011: "Ring of Chaos",
  30012: "Pressure",
};

layer(Repository)("The custom seed in git", (it) => {
  it.effect("keeps the numbers that players' cards and records refer to", () =>
    Effect.gen(function* () {
      const seed = yield* readCustomSeed;
      assert.deepInclude(namesIn(seed, "groups"), {
        50001: "Hyper-Ego",
        50002: "Birth",
        50003: "BURN",
        50004: "Club Icarus",
        50005: "Version Up",
        50006: "K",
        50007: "Savior",
        50008: "Can You Entertain?",
        50009: "Ring of Chaos",
        50010: "Pressure",
      });
      assert.deepInclude(namesIn(seed, "themes"), THEMES);
      assert.deepInclude(namesIn(seed, "songs"), SONGS);
      for (const [table, first, last] of [
        ["group_members", FIRST_NEW_CODE, 50_043],
        ["card_designs", FIRST_NEW_CODE, 50_078],
        ["card_edges", FIRST_NEW_EDGES, 1_011],
        ["event_missions", FIRST_NEW_MISSION, 10_048],
      ] as const) {
        const numbers = addedIn(seed, table).map(({ code }) => Number(code));
        const expected = Array.from({ length: last - first + 1 }, (_, index) => first + index);
        assert.includeMembers(numbers, expected);
      }
    }),
  );

  it.effect("has everything that it refers to", () =>
    Effect.gen(function* () {
      const seed = yield* readCustomSeed;
      assert.deepStrictEqual(
        CONTENT_TABLES.flatMap((table) => findLooseEnds(seed, table)),
        [],
      );
      const beatmaps = new Set(readdirSync(join(REPOSITORY, "custom/seed/beatmaps")));
      const missing = uploadsOf(seed.changes)
        .flatMap(({ paths }) => paths.map((path) => basename(path)))
        .filter((file) => file.endsWith(".seq") && !beatmaps.has(file));
      assert.deepStrictEqual(missing, []);
    }),
  );
});

const digest = (content: string) =>
  new Bun.CryptoHasher("sha256").update(content).digest("hex").slice(0, 16);

/** How many rows each table has, and a hash of them, because the rows of the original game may not be in git. */
const fingerprint = (seed: Seed) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* Database.migrate;
    yield* fillDatabase(seed);
    const tables = yield* Effect.forEach(CONTENT_TABLES, (table) =>
      Effect.map(
        readRows(table),
        (rows) => [getTableName(table), `${rows.length} ${digest(JSON.stringify(rows))}`] as const,
      ),
    );
    const revisions = yield* db
      .select({
        id: contentRevisions.id,
        content: contentRevisions.content,
        catalog: contentRevisions.catalog,
      })
      .from(contentRevisions)
      .orderBy(contentRevisions.id);
    return {
      ...Object.fromEntries(tables),
      revisions: revisions.map(
        ({ id, ...revision }) => `${id} ${digest(JSON.stringify(revision))}`,
      ),
    };
  }).pipe(Effect.provide(anotherDatabase()));

const matchesSnapshot = (seed: Seed) =>
  Effect.map(fingerprint(seed), (found) => expect(found).toMatchSnapshot(seed));

const isIncomplete = ["work/catalog", "content/seed"].some(
  (folder) => !existsSync(join(REPOSITORY, folder)),
);

/** Only computers with the game's files and our pictures and music can run these. After `sslo seed save`, use -u. */
layer(Repository)("The real seeds", (it) => {
  it.effect.skipIf(isIncomplete)("give the original game", () => matchesSnapshot("retail"));

  it.effect.skipIf(isIncomplete)("give the original game and everything we made", () =>
    matchesSnapshot("custom"),
  );
});
