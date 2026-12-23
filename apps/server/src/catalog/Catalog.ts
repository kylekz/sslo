import { join } from "node:path";
import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { AppConfig } from "../AppConfig.ts";

const Song = Schema.Struct({
  code: Schema.Int,
  /** Which group's cards play this song. */
  groupData: Schema.Int,
  easyPatternCount: Schema.Int,
  normalPatternCount: Schema.Int,
  hardPatternCount: Schema.Int,
  /** The highest share of missed notes, in percent, that still earns this many stars. */
  twoStarMaxMiss: Schema.Finite,
  threeStarMaxMiss: Schema.Finite,
});
export type Song = typeof Song.Type;

const SongLength = Schema.Struct({ code: Schema.Int, seconds: Schema.Finite });

const Card = Schema.Struct({
  code: Schema.Int,
  groupID: Schema.Int,
  artistID: Schema.Int,
  theme: Schema.Int,
});
export type Card = typeof Card.Type;

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>): ReadonlyMap<number, A> =>
  new Map(rows.map((row) => [row.code, row]));

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;

  /** Tables are checked while starting, so a broken one stops the server instead of a player's game. */
  const table = <A extends { readonly code: number }, I>(name: string, row: Schema.Codec<A, I>) =>
    files.readFileString(join(contentRoot, "work/catalog", `${name}.json`)).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(row)))),
      Effect.map(byCode),
      Effect.withSpan("Catalog.load", { attributes: { table: name } }),
    );

  return yield* Effect.all(
    { songs: table("msd", Song), songLengths: table("song_lengths", SongLength), cards: table("cdd", Card) },
    { concurrency: "unbounded" },
  );
});

/** The game's own rules and prices, from the same tables the client downloads. */
export class Catalog extends Context.Service<Catalog, Effect.Success<typeof make>>()("@sslo/server/catalog/Catalog") {
  static readonly layer = Layer.effect(Catalog, make);
}
