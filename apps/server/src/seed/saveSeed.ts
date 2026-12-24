import { GameCatalog } from "@sslo/content/catalog";
import { findCatalogChanges } from "@sslo/content/catalogChanges";
import { findChanges } from "@sslo/content/changes";
import { GameContent } from "@sslo/content/GameContent";
import { Database } from "@sslo/database/Database";
import { contentDraft, contentRevisions } from "@sslo/database/schema";
import { desc, eq, getTableName, sql } from "drizzle-orm";
import { Effect, type Layer, Schema } from "effect";
import { type CustomSeed, readCustomSeed, writeCustomSeed } from "./customSeed.ts";
import { customCatalog, fillDatabase } from "./fillDatabase.ts";
import { CONTENT_TABLES } from "./kinds.ts";
import { findTableChanges, readRows } from "./rows.ts";
import { SeedError } from "./SeedError.ts";
import { seedOf } from "./seedOf.ts";
import { saveUploads, uploadsOf } from "./uploads.ts";

const MOST_NAMED = 5;

/** Reads all of it at one moment, even if somebody uses the panel meanwhile. */
const atOnce = <A, E, R>(read: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Database, ({ db, transaction }) =>
    transaction(
      db
        .execute(sql`set transaction isolation level repeatable read`)
        .pipe(Effect.andThen(db.execute(sql`set local time zone 'UTC'`)), Effect.andThen(read)),
    ),
  );

const readAllRows = Effect.gen(function* () {
  const rows = yield* Effect.forEach(CONTENT_TABLES, readRows);
  return new Map(CONTENT_TABLES.map((table, index) => [getTableName(table), rows[index] ?? []]));
});

const originalRows = Effect.gen(function* () {
  yield* Database.migrate;
  const { added } = yield* fillDatabase("retail");
  if (added.length === 0) return yield* Effect.die("the database to compare with has to be empty");
  return yield* atOnce(readAllRows);
});

/** What is live, which has to be all there is. A seed only knows one state, and publishes it. */
const readPublication = Effect.gen(function* () {
  const { db } = yield* Database;
  const [live] = yield* db
    .select()
    .from(contentRevisions)
    .orderBy(desc(contentRevisions.id))
    .limit(1);
  if (live === undefined) return yield* Effect.die("nothing is published");
  const { publishedAt } = live;
  const catalog = yield* Schema.decodeUnknownEffect(GameCatalog)(live.catalog);
  const published = yield* Schema.decodeUnknownEffect(GameContent)(live.content);
  const [draft] = yield* db.select().from(contentDraft);
  const content = yield* Schema.decodeUnknownEffect(GameContent)(draft?.content ?? live.content);
  const next = yield* customCatalog(content, publishedAt);
  const differences = [
    ...findChanges(published, content),
    ...findCatalogChanges(catalog, next),
    ...findCatalogChanges(next, catalog),
  ].map(({ kind, ...what }) => `${kind} ${JSON.stringify(what)}`);
  if (differences.length > 0)
    return yield* new SeedError({
      message: [
        "The panel has changes that are not live, so publish them first:",
        ...differences.slice(0, MOST_NAMED),
      ].join("\n  "),
    });
  return { publishedAt, content };
});

/**
 * Fails unless the database has the publication of the last seed, and so everything in it. Two databases give the next
 * number to different things, so saving one after the other would give numbers of the first to things of the second.
 */
const checkOrigin = Effect.fnUntraced(function* ({ publication }: CustomSeed) {
  const { db } = yield* Database;
  if ((yield* seedOf) === "retail")
    return yield* new SeedError({
      message:
        "This database only started with the original game, so what is new in it has numbers that the custom seed uses for other things. Add it to a sandbox made with --seed custom, and save that one",
    });
  const isLast = eq(contentRevisions.publishedAt, publication.publishedAt);
  if ((yield* db.$count(contentRevisions, isLast)) === 0)
    return yield* new SeedError({
      message:
        "This database was not filled from custom/seed as it is now, so its numbers could mean other things. Make a new sandbox, add what is new there, and save that one",
    });
});

/**
 * Writes everything in a panel's database that differs from the original game to custom/seed and content/seed.
 * Returns what each table has.
 */
export const saveSeed = Effect.fn("saveSeed")(function* <E>(
  /** An empty database, which gets the original game to compare with. */
  empty: Layer.Layer<Database, E>,
) {
  yield* checkOrigin(yield* readCustomSeed);
  const originals = yield* Effect.provide(originalRows, empty);
  const { publication, rows } = yield* atOnce(
    Effect.all({ publication: readPublication, rows: readAllRows }),
  );
  const changes = new Map(
    CONTENT_TABLES.flatMap((table) => {
      const name = getTableName(table);
      const found = findTableChanges(table, originals.get(name) ?? [], rows.get(name) ?? []);
      const isSame = Object.values(found).every((some) => some.length === 0);
      return isSame ? [] : [[name, found] as const];
    }),
  );

  yield* saveUploads(uploadsOf(changes));
  yield* writeCustomSeed(
    { changes, publication },
    // Also what is gone, so that it can still be named
    new Map([...rows].map(([name, some]) => [name, [...(originals.get(name) ?? []), ...some]])),
  );
  return [...changes].map(
    ([name, { added, changed, removed }]) =>
      `${name}: ${added.length} added, ${changed.length} changed, ${removed.length} removed`,
  );
});
