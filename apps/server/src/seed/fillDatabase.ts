import { GameCatalog } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { nextCatalog } from "@sslo/content/nextCatalog";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { contentDraft, contentRevisions } from "@sslo/database/schema";
import { asc, getTableName, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import type { Seed } from "../AppConfig.ts";
import { type CustomSeed, readCustomSeed } from "./customSeed.ts";
import { CONTENT_KINDS, type ContentKind } from "./kinds.ts";
import { addRows, applyTableChanges, continueNumbers, readRows } from "./rows.ts";
import { addUploads, uploadsOf } from "./uploads.ts";

/** Any fixed number works. It keeps servers that start together from filling the same database. */
const FILL_LOCK = 550_127;

const isEmpty = Effect.fnUntraced(function* ({ tables }: ContentKind) {
  const { db } = yield* Database;
  const counts = yield* Effect.forEach(tables, (table) => db.$count(table));
  return counts.every((count) => count === 0);
});

/**
 * What players can collect once everything we made is published on top of the original game. Whatever is not finished in
 * the panel has to wait, as with any publication.
 */
export const customCatalog = Effect.fnUntraced(function* (publishedAt: Date) {
  const { db } = yield* Database;
  const [first] = yield* db
    .select({ catalog: contentRevisions.catalog })
    .from(contentRevisions)
    .orderBy(asc(contentRevisions.id))
    .limit(1);
  const original = yield* Schema.decodeUnknownEffect(GameCatalog)(first?.catalog);
  const { catalog, released } = yield* readCatalog();
  return nextCatalog(catalog, original, released, publishedAt.getTime()).catalog;
});

/** Changes the original rows of these kinds into ours. */
const addCustomRows = Effect.fnUntraced(function* (
  kinds: ReadonlyArray<ContentKind>,
  changes: CustomSeed["changes"],
) {
  const { db } = yield* Database;
  const tables = yield* Effect.forEach(
    kinds.flatMap((kind) => kind.tables),
    Effect.fnUntraced(function* (table) {
      const originals = yield* readRows(table);
      const found = changes.get(getTableName(table));
      const rows =
        found === undefined ? originals : yield* applyTableChanges(table, originals, found);
      return { table, rows };
    }),
  );
  // All rows are written again, because changed ones can refer to new ones, and removed ones would take others along
  yield* Effect.forEach(tables.toReversed(), ({ table }) => db.delete(table));
  yield* Effect.forEach(tables, ({ table, rows }) => addRows(table, rows));

  const names = new Set(tables.map(({ table }) => getTableName(table)));
  yield* addUploads(uploadsOf(new Map([...changes].filter(([name]) => names.has(name)))));
});

/**
 * Gives a new database its content: only the original game, or also everything we made. Each kind of content is only
 * added while its tables are empty, so nothing that is there ever changes. Where something is published already, a new
 * kind waits in the draft for the next publication. Returns whether there was anything to add.
 */
export const fillDatabase = Effect.fn("fillDatabase")(function* (seed: Seed) {
  const { db, transaction } = yield* Database;
  const filled = yield* transaction(
    Effect.gen(function* () {
      yield* db.execute(sql`set local lock_timeout = 0`);
      yield* db.execute(sql`select pg_advisory_xact_lock(${FILL_LOCK})`);
      const kinds = yield* Effect.filter(CONTENT_KINDS, isEmpty);
      if (kinds.length === 0) return kinds;
      const isNew = (yield* db.$count(contentRevisions)) === 0;

      yield* Effect.forEach(kinds, ({ addOriginals }) => addOriginals);
      if (isNew) {
        yield* continueNumbers(contentRevisions);
        const { catalog } = yield* readCatalog();
        yield* db
          .insert(contentRevisions)
          .values({ content: ORIGINAL_CONTENT, catalog, publishedAt: new Date(0) });
      }

      if (seed === "custom") {
        const { changes, publication } = yield* readCustomSeed;
        yield* addCustomRows(kinds, changes);
        if (isNew) {
          const { content, publishedAt } = publication;
          const catalog = yield* customCatalog(publishedAt);
          yield* db.insert(contentDraft).values({ content });
          yield* db.insert(contentRevisions).values({ content, catalog, publishedAt });
        }
      }
      yield* Effect.forEach(
        kinds.flatMap(({ tables }) => tables),
        continueNumbers,
      );
      return kinds;
    }),
  );
  for (const { name } of filled) yield* Effect.logInfo(`Filled ${name} from the ${seed} seed`);
  return filled.length > 0;
});
