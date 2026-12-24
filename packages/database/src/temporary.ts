import { PgClient } from "@effect/sql-pg";
import { Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { Database } from "./Database.ts";

/** An empty database next to the one at this address, which is gone afterwards. */
export const temporaryDatabase = (address: string) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const name = `temporary_${crypto.randomUUID().replaceAll("-", "")}`;
      const admin = <A, E>(use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>) =>
        Effect.flatMap(SqlClient.SqlClient, use).pipe(
          Effect.provide(PgClient.layer({ url: Redacted.make(address), maxConnections: 1 })),
          Effect.orDie,
        );
      yield* Effect.acquireRelease(
        admin((sql) => sql`create database ${sql(name)}`),
        () => admin((sql) => sql`drop database ${sql(name)} with (force)`),
      );
      const url = new URL(address);
      url.pathname = `/${name}`;
      // Effect would share the one for the database next to it, if that is in use as well
      return Layer.fresh(Database.layerNoDeps).pipe(
        Layer.provide(PgClient.layer({ url: Redacted.make(url.href) })),
      );
    }),
  );
