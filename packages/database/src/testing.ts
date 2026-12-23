import { PgClient } from "@effect/sql-pg";
import { Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { Database } from "./Database.ts";

const ADMIN_URL = process.env.DATABASE_URL ?? "postgres://sslo:sslo@127.0.0.1:5442/sslo";

/** A real Postgres database that only this test file uses, so row locks and constraints behave as in production. */
export const DatabaseTest = Layer.unwrap(
  Effect.gen(function* () {
    const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
    const admin = <A, E>(use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>) =>
      Effect.flatMap(SqlClient.SqlClient, use).pipe(
        Effect.provide(PgClient.layer({ url: Redacted.make(ADMIN_URL), maxConnections: 1 })),
        Effect.orDie,
      );
    yield* Effect.acquireRelease(
      admin((sql) => sql`create database ${sql(name)}`),
      () => admin((sql) => sql`drop database ${sql(name)} with (force)`),
    );
    const url = new URL(ADMIN_URL);
    url.pathname = `/${name}`;
    return Database.layerNoDeps.pipe(
      Layer.provide(PgClient.layer({ url: Redacted.make(url.href) })),
    );
  }),
);
