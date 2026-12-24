import { Database } from "@sslo/database/Database";
import { favorites, plays } from "@sslo/database/schema";
import { and, count, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";

type Kind = (typeof favorites.$inferSelect)["kind"];

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { cards, songs } = yield* Catalog;

  /** Everything a player can choose. Publications add more while the server runs. */
  const choices = (kind: Kind): Iterable<number> => {
    switch (kind) {
      case "song":
        return songs.keys();
      case "group":
        return songs.values().map((song) => song.groupData);
      case "book_group":
        return cards.values().map((card) => card.groupID);
    }
  };

  /** Ignores codes that do not exist. */
  const add = (playerId: number, kind: Kind, codes: ReadonlyArray<number>) => {
    const known = new Set(choices(kind));
    const added = codes.filter((code) => known.has(code)).map((code) => ({ playerId, kind, code }));
    return added.length === 0
      ? Effect.void
      : db.insert(favorites).values(added).onConflictDoNothing().pipe(Effect.asVoid, Effect.orDie);
  };

  const remove = (playerId: number, kind: Kind, codes: ReadonlyArray<number>) =>
    db
      .delete(favorites)
      .where(
        and(
          eq(favorites.playerId, playerId),
          eq(favorites.kind, kind),
          inArray(favorites.code, codes),
        ),
      )
      .pipe(Effect.asVoid, Effect.orDie);

  const replace = Effect.fnUntraced(function* (
    playerId: number,
    kind: Kind,
    codes: ReadonlyArray<number>,
  ) {
    yield* db
      .delete(favorites)
      .where(and(eq(favorites.playerId, playerId), eq(favorites.kind, kind)))
      .pipe(Effect.orDie);
    yield* add(playerId, kind, codes);
  });

  const list = Effect.fn("Favorites.list")(function* (playerId: number) {
    const rows = yield* db.select().from(favorites).where(eq(favorites.playerId, playerId));
    const codesOf = (kind: Kind) => rows.filter((row) => row.kind === kind).map(({ code }) => code);
    return {
      songs: codesOf("song"),
      groups: codesOf("group"),
      bookGroups: codesOf("book_group"),
    };
  }, Effect.orDie);

  /** How often the player has finished each song. */
  const playCounts = Effect.fn("Favorites.playCounts")((playerId: number) =>
    db
      .select({ songCode: plays.songCode, count: count() })
      .from(plays)
      .where(
        and(eq(plays.playerId, playerId), isNotNull(plays.completedAt), isNull(plays.rejection)),
      )
      .groupBy(plays.songCode)
      .pipe(Effect.orDie),
  );

  return { add, remove, replace, list, playCounts };
});

export class Favorites extends Context.Service<Favorites, Effect.Success<typeof make>>()(
  "@sslo/server/songs/Favorites",
) {
  static readonly layer = Layer.effect(Favorites, make);
}
