import { Database } from "@sslo/database/Database";
import { getTableName, sql } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { Effect, Schema } from "effect";
import { isDeepStrictEqual } from "node:util";
import { SeedError } from "./SeedError.ts";

/** A row as Postgres writes it in JSON, by the names of the columns. This works for any table and any type. */
export type Row = Readonly<Record<string, Schema.Json>>;

/** What is different from the original game in one table. */
export const TableChanges = Schema.Struct({
  added: Schema.Array(Schema.JsonObject),
  /** Only the number of each row and the columns that have another value. */
  changed: Schema.Array(Schema.JsonObject),
  /** Only the numbers. */
  removed: Schema.Array(Schema.JsonObject),
});
export type TableChanges = typeof TableChanges.Type;

const keyColumns = (table: PgTable): ReadonlyArray<string> => {
  const { columns, primaryKeys } = getTableConfig(table);
  const [several] = primaryKeys;
  return (several?.columns ?? columns.filter(({ primary }) => primary)).map(({ name }) => name);
};

const pick = (row: Row, columns: ReadonlyArray<string>): Row =>
  Object.fromEntries(columns.map((name) => [name, row[name] ?? null]));

/** The rows of a table by what identifies them, which is one number for nearly all. */
export const byKey = (table: PgTable, rows: ReadonlyArray<Row>): ReadonlyMap<string, Row> => {
  const columns = keyColumns(table);
  return new Map(rows.map((row) => [columns.map((name) => JSON.stringify(row[name])).join(), row]));
};

export const findTableChanges = (
  table: PgTable,
  originals: ReadonlyArray<Row>,
  rows: ReadonlyArray<Row>,
): TableChanges => {
  const key = keyColumns(table);
  const before = byKey(table, originals);
  const after = byKey(table, rows);
  return {
    added: [...after].flatMap(([id, row]) => (before.has(id) ? [] : [row])),
    changed: [...after].flatMap(([id, row]) => {
      const original = before.get(id);
      if (original === undefined) return [];
      const columns = Object.keys(row).filter(
        (name) => !isDeepStrictEqual(row[name], original[name]),
      );
      return columns.length === 0 ? [] : [pick(row, [...key, ...columns])];
    }),
    removed: [...before].flatMap(([id, row]) => (after.has(id) ? [] : [pick(row, key)])),
  };
};

/** Fails if the original game is not the one that the changes were made for. */
export const applyTableChanges = Effect.fnUntraced(function* (
  table: PgTable,
  originals: ReadonlyArray<Row>,
  { added, changed, removed }: TableChanges,
) {
  const rows = new Map(byKey(table, originals));
  const check = (id: string, isExpected: boolean) =>
    rows.has(id) === isExpected
      ? Effect.void
      : Effect.fail(
          new SeedError({
            message: `custom/seed/${getTableName(table)}.json does not fit the original game, which ${isExpected ? "has no" : "already has a"} row ${id}`,
          }),
        );
  for (const [id] of byKey(table, removed)) {
    yield* check(id, true);
    rows.delete(id);
  }
  for (const [id, columns] of byKey(table, changed)) {
    yield* check(id, true);
    rows.set(id, { ...rows.get(id), ...columns });
  }
  for (const [id, row] of byKey(table, added)) {
    yield* check(id, false);
    rows.set(id, row);
  }
  return [...rows.values()];
});

const Found = Schema.Array(Schema.Struct({ row: Schema.JsonObject }));

export const readRows = Effect.fn("readRows")(function* (table: PgTable) {
  const { db } = yield* Database;
  const key = keyColumns(table).map((name) => sql`t.${sql.identifier(name)}`);
  const { rows } = yield* db.execute(
    sql`select row_to_json(t) as row from ${table} t order by ${sql.join(key, sql`, `)}`,
  );
  return (yield* Schema.decodeUnknownEffect(Found)(rows)).map(({ row }) => row);
});

export const addRows = Effect.fn("addRows")(function* (table: PgTable, rows: ReadonlyArray<Row>) {
  const { db } = yield* Database;
  // Rows from before a column was added get its default, so they cannot go together with the others
  for (const [names, alike] of Map.groupBy(rows, (row) => Object.keys(row).join())) {
    const columns = sql.join(
      names.split(",").map((name) => sql.identifier(name)),
      sql`, `,
    );
    yield* db.execute(sql`
      insert into ${table} (${columns})
      select ${columns} from json_populate_recordset(null::${table}, ${JSON.stringify(alike)}::json)`);
  }
});

/**
 * Makes the next new row get the number after the highest one, in tables where Postgres counts. Some tables have a
 * number that new rows start from, above those of the original game.
 */
export const continueNumbers = Effect.fnUntraced(function* (table: PgTable) {
  const { db } = yield* Database;
  for (const { name, generatedIdentity } of getTableConfig(table).columns) {
    if (generatedIdentity === undefined) continue;
    const first = Number(generatedIdentity.sequenceOptions?.startWith ?? 1);
    yield* db.execute(sql`
      select setval(
        pg_get_serial_sequence(${getTableName(table)}, ${name}),
        greatest(coalesce(max(${sql.identifier(name)}), 0) + 1, ${first}),
        false
      )
      from ${table}`);
  }
});
