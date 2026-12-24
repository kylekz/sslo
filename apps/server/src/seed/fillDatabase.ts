import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { nextCatalog } from "@sslo/content/nextCatalog";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { contentDraft, contentRevisions, databaseSeed } from "@sslo/database/schema";
import type { Seed } from "@sslo/database/types";
import { getTableName, sql } from "drizzle-orm";
import { Effect } from "effect";
import { type CustomSeed, readCustomSeed } from "./customSeed.ts";
import { CONTENT_KINDS, type ContentKind } from "./kinds.ts";
import { addRows, applyTableChanges, continueNumbers, readRows } from "./rows.ts";
import { SeedError } from "./SeedError.ts";
import { readOriginalCatalog, seedOf } from "./seedOf.ts";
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
export const customCatalog = Effect.fnUntraced(function* (
  { events }: Pick<GameContent, "events">,
  publishedAt: Date,
) {
  const original = yield* readOriginalCatalog;
  if (original === undefined) return yield* Effect.die("the original game is not published");
  const { catalog, released } = yield* readCatalog();
  return nextCatalog(catalog, original, released, events, publishedAt.getTime()).catalog;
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

const NO_CHOICE = `This database is new, so choose what it starts with. Add one of these to "sslo up" or "sslo sandbox":

  --seed custom    The original game and everything we made
  --seed retail    Only the original game

Without the sslo command, run this once before the first start, with "custom" or "retail" at the end:

  docker compose run --rm --build server bun scripts/seed.ts custom
`;

/** Adds what the original game had of these kinds to publications that were made before the kinds existed. */
const addToPublications = Effect.fnUntraced(function* (kinds: ReadonlyArray<ContentKind>) {
  const { db } = yield* Database;
  const { catalog } = yield* readCatalog();
  const originals = Object.fromEntries(
    kinds.flatMap(({ inCatalog = [] }) => inCatalog.map((key) => [key, catalog[key]])),
  );
  // What is there already wins
  yield* db.update(contentRevisions).set({
    catalog: sql`${JSON.stringify(originals)}::jsonb || ${contentRevisions.catalog}`,
  });
});

/**
 * Gives a new database its content, which needs a choice of seed. From then on, the database remembers it. A kind of
 * content that a later version adds comes from the same seed, without choosing again.
 *
 * Each kind is only added while its tables are empty, so nothing that is there ever changes. Where something is
 * published already, what we made of a new kind waits in the draft for the next publication. Returns the seed and what
 * was added.
 */
export const fillDatabase = Effect.fn("fillDatabase")(function* (choice?: Seed) {
  const { db, transaction } = yield* Database;
  const { seed, added } = yield* transaction(
    Effect.gen(function* () {
      yield* db.execute(sql`set local lock_timeout = 0`);
      yield* db.execute(sql`select pg_advisory_xact_lock(${FILL_LOCK})`);
      const recorded = yield* seedOf;
      const seed = recorded ?? choice;
      if (seed === undefined) return yield* new SeedError({ message: NO_CHOICE });
      if (choice !== undefined && choice !== seed)
        return yield* new SeedError({
          message: `This database was filled from the ${seed} seed, and that cannot change. Leave out --seed, or choose "${choice}" for a new database`,
        });
      yield* db.insert(databaseSeed).values({ seed }).onConflictDoNothing();

      const kinds = yield* Effect.filter(CONTENT_KINDS, isEmpty);
      if (kinds.length === 0) return { seed, added: [] };
      const isNew = (yield* db.$count(contentRevisions)) === 0;

      yield* Effect.forEach(kinds, ({ addOriginals }) => addOriginals);
      if (isNew) {
        yield* continueNumbers(contentRevisions);
        const { catalog } = yield* readCatalog();
        yield* db.insert(contentRevisions).values({
          content: ORIGINAL_CONTENT,
          // Like in any publication, events come with their place on the schedule, which is empty
          catalog: { ...catalog, events: [] },
          publishedAt: new Date(0),
        });
      } else yield* addToPublications(kinds);

      if (seed === "custom") {
        const { changes, publication } = yield* readCustomSeed;
        yield* addCustomRows(kinds, changes);
        if (isNew) {
          const { content, publishedAt } = publication;
          const catalog = yield* customCatalog(content, publishedAt);
          yield* db.insert(contentDraft).values({ content });
          yield* db.insert(contentRevisions).values({ content, catalog, publishedAt });
        }
      }
      yield* Effect.forEach(
        kinds.flatMap(({ tables }) => tables),
        continueNumbers,
      );
      return { seed, added: kinds.map(({ name }) => name) };
    }),
  );
  for (const name of added) yield* Effect.logInfo(`Filled ${name} from the ${seed} seed`);
  return { seed, added };
});
