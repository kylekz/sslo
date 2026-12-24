import { GameCatalog } from "@sslo/content/catalog";
import { GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { nextCatalog } from "@sslo/content/nextCatalog";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { contentDraft, contentRevisions } from "@sslo/database/schema";
import { desc, eq, max, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { Context, DateTime, Effect, Layer, Schema } from "effect";

type Publication = typeof contentRevisions.$inferSelect;

/** What was saved before there was more to decide lacks it. */
const readContent = Schema.decodeUnknownEffect(GameContent);

const make = Effect.gen(function* () {
  const database = yield* Database;
  const { db, transaction } = database;

  /** Publications never change, so the last one is only read again when there is a newer one. */
  let last: Publication | undefined;

  const live = Effect.gen(function* () {
    const [newest] = yield* db
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .orderBy(desc(contentRevisions.id))
      .limit(1);
    if (newest === undefined) {
      return yield* Effect.die("the game server has to start once before the panel can be used");
    }
    if (last?.id === newest.id) return last;
    const [found] = yield* db
      .select()
      .from(contentRevisions)
      .where(eq(contentRevisions.id, newest.id));
    if (found === undefined) return yield* Effect.die("the publication disappeared");
    // Older publications lack what was added to the catalog since
    const catalog = yield* Schema.decodeUnknownEffect(GameCatalog)(found.catalog);
    last = { ...found, catalog, content: yield* readContent(found.content) };
    return last;
  }).pipe(Effect.orDie);

  /** The schedule, the shop and song rewards as they are in the draft. */
  const current = Effect.gen(function* () {
    const [saved] = yield* db.select().from(contentDraft);
    return saved === undefined
      ? { content: ORIGINAL_CONTENT, version: 0 }
      : { content: yield* readContent(saved.content), version: saved.version };
  }).pipe(Effect.orDie);

  /** What players can collect: now, in the draft, and after publishing it. */
  const catalogs = Effect.gen(function* () {
    const { catalog: published } = yield* live;
    const { catalog: draft, released } = yield* readCatalog().pipe(
      Effect.provideService(Database, database),
    );
    const { events } = (yield* current).content;
    const { epochMilliseconds } = yield* DateTime.now;
    return {
      live: published,
      draft,
      released,
      next: nextCatalog(draft, published, released, events, epochMilliseconds),
    };
  });

  /** Reads the draft and keeps other admins from changing anything until the transaction ends. */
  const lock = Effect.gen(function* () {
    yield* db
      .insert(contentDraft)
      .values({ content: ORIGINAL_CONTENT, version: 0 })
      .onConflictDoNothing();
    yield* db.select({ id: contentDraft.id }).from(contentDraft).for("update");
    return yield* current;
  }).pipe(Effect.orDie);

  /**
   * Changes what players can collect. The draft counts it as a change of its own, so nobody publishes something they
   * have not seen.
   */
  const change = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    transaction(
      Effect.gen(function* () {
        yield* lock;
        const result = yield* effect;
        yield* db
          .update(contentDraft)
          .set({ version: sql`${contentDraft.version} + 1` })
          .pipe(Effect.orDie);
        return result;
      }),
    );

  /** The number after the highest one so far. The lock of `change` keeps other admins from getting the same one. */
  const nextCode = Effect.fnUntraced(function* (table: PgTable, column: PgColumn, first: number) {
    const [last] = yield* db.select({ code: max(column) }).from(table);
    return Math.max(Number(last?.code ?? 0) + 1, first);
  }, Effect.orDie);

  return { live, current, catalogs, lock, change, nextCode };
});

/** What the next publication would contain. All admins work on the same draft. */
export class Draft extends Context.Service<Draft, Effect.Success<typeof make>>()(
  "@sslo/admin/Draft",
) {
  static readonly layer = Layer.effect(Draft, make);
}
