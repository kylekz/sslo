import { GameContent } from "@sslo/content/GameContent";
import { getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { Effect, FileSystem, Schema } from "effect";
import { join } from "node:path";
import { seedFolders } from "./folders.ts";
import { CONTENT_TABLES } from "./kinds.ts";
import { byKey, type Row, TableChanges } from "./rows.ts";

/** What everything we made goes live with: the schedule, the prices and the song rewards. */
const Publication = Schema.Struct({ publishedAt: Schema.DateFromString, content: GameContent });

/** Everything we changed and added, as custom/seed describes it. */
export type CustomSeed = {
  /** By the name of the table. One that is not in here is as in the original game. */
  readonly changes: ReadonlyMap<string, TableChanges>;
  readonly publication: typeof Publication.Type;
};

export type RowsByTable = ReadonlyMap<string, ReadonlyArray<Row>>;

const PUBLICATION = "publication";

/** JSON has no comments, so this column says in words which row it is. It is written for people and never read. */
const COMMENT = "//";

const withoutComment = ({ [COMMENT]: _, ...row }: Row): Row => row;

const seedFile = (name: string) =>
  Effect.map(seedFolders, ({ descriptions }) => join(descriptions, `${name}.json`));

const read = Effect.fnUntraced(function* <A, I>(name: string, schema: Schema.Codec<A, I>) {
  const files = yield* FileSystem.FileSystem;
  const text = yield* files.readFileString(yield* seedFile(name));
  return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text);
});

export const readCustomSeed = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const changes = new Map<string, TableChanges>();
  for (const name of CONTENT_TABLES.map(getTableName)) {
    if (!(yield* files.exists(yield* seedFile(name)))) continue;
    const { added, changed, removed } = yield* read(name, TableChanges);
    changes.set(name, {
      added: added.map(withoutComment),
      changed: changed.map(withoutComment),
      removed: removed.map(withoutComment),
    });
  }
  return { changes, publication: yield* read(PUBLICATION, Publication) } satisfies CustomSeed;
}).pipe(Effect.withSpan("readCustomSeed"));

/** The seed that is there before a new one is saved. There is none the first time. */
export const readLastSeed = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  return (yield* files.exists(yield* seedFile(PUBLICATION))) ? yield* readCustomSeed : undefined;
});

/** The name of a row, or of the rows it refers to, such as "Birth, HeeJin" for a card. */
const nameOf = (table: PgTable, row: Row, rows: RowsByTable): ReadonlyArray<string> => {
  if (Schema.is(Schema.String)(row.name)) return [row.name];
  const names = getTableConfig(table).foreignKeys.flatMap(({ reference }) => {
    const { columns, foreignTable } = reference();
    const id = columns.map(({ name }) => JSON.stringify(row[name])).join();
    const parent = byKey(foreignTable, rows.get(getTableName(foreignTable)) ?? []).get(id);
    return parent === undefined ? [] : nameOf(foreignTable, parent, rows);
  });
  return [...new Set(names)];
};

/** Writes a file for each table with changes. `rows` has the rows of all tables, also those that are gone. */
export const writeCustomSeed = Effect.fn("writeCustomSeed")(function* (
  { changes, publication }: CustomSeed,
  rows: RowsByTable,
) {
  const files = yield* FileSystem.FileSystem;
  const write = Effect.fnUntraced(function* (name: string, content: Schema.Json) {
    yield* files.writeFileString(yield* seedFile(name), `${JSON.stringify(content, null, 2)}\n`);
  });
  yield* files.makeDirectory((yield* seedFolders).descriptions, { recursive: true });
  for (const table of CONTENT_TABLES) {
    const name = getTableName(table);
    const changed = changes.get(name);
    if (changed === undefined) {
      yield* files.remove(yield* seedFile(name), { force: true });
      continue;
    }
    const known = byKey(table, rows.get(name) ?? []);
    const commented = (some: ReadonlyArray<Row>) =>
      [...byKey(table, some)].map(([id, row]) => {
        const names = nameOf(table, known.get(id) ?? row, rows);
        const isNamed = names.length === 0 || row.name !== undefined;
        return isNamed ? row : { [COMMENT]: names.join(", "), ...row };
      });
    yield* write(name, {
      added: commented(changed.added),
      changed: commented(changed.changed),
      removed: commented(changed.removed),
    });
  }
  yield* write(PUBLICATION, yield* Schema.encodeEffect(Publication)(publication));
});
