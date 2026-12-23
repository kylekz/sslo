import { PgClient } from "@effect/sql-pg";
import { sql } from "drizzle-orm";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import * as PgDrizzle from "drizzle-orm/effect-postgres";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Cause, Config, Context, Effect, Layer } from "effect";
import { isSqlError } from "effect/sql/SqlError";
import { fileURLToPath } from "node:url";

const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Any fixed number works. It keeps servers that start together from migrating at the same time. */
const MIGRATION_LOCK = 550_126;

const make = Effect.gen(function* () {
  const db = yield* PgDrizzle.makeWithDefaults();

  /**
   * Queries made through `db` inside the effect join the transaction, and any failure rolls all of it back.
   * No caller can recover from a broken connection, so that crashes the request instead of being a result.
   */
  const transaction = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.mapError(effect, (error) => ({ _tag: "Rollback" as const, error })).pipe(
      db.$client.withTransaction,
      Effect.catchTags({ SqlError: Effect.die, Rollback: ({ error }) => Effect.fail(error) }),
    );

  return { db, transaction };
});

export class Database extends Context.Service<Database, Effect.Success<typeof make>>()(
  "@sslo/server/db/Database",
) {
  static readonly layerNoDeps = Layer.effect(Database, make);

  static readonly layer = Database.layerNoDeps.pipe(
    Layer.provide(
      PgClient.layerConfig({
        url: Config.Redacted("DATABASE_URL"),
        maxConnections: Config.Int("DATABASE_CONNECTIONS").pipe(Config.withDefault(20)),
        // Something is wrong when a query takes this long, and giving up lets the other players carry on
        acquireTimeout: Config.succeed("10 seconds"),
        startupParameters: Config.succeed({ lock_timeout: "10s", statement_timeout: "20s" }),
      }),
    ),
  );

  static readonly migrate = Effect.gen(function* () {
    const { db, transaction } = yield* Database;
    yield* transaction(
      Effect.gen(function* () {
        yield* db.execute(sql`set local lock_timeout = 0`);
        yield* db.execute(sql`set local statement_timeout = 0`);
        yield* db.execute(sql`select pg_advisory_xact_lock(${MIGRATION_LOCK})`);
        yield* migrate(db, { migrationsFolder: MIGRATIONS });
      }),
    );
  });
}

/** True when a row with the same unique value already exists. */
export const isUniqueViolation = (error: EffectDrizzleQueryError): boolean => {
  if (!Cause.isCause(error.cause)) return false;
  const failure = Cause.squash(error.cause);
  return isSqlError(failure) && failure.reason._tag === "UniqueViolation";
};
