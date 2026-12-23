import { Database } from "@sslo/database/Database";
import { favorites, plays } from "@sslo/database/schema";
import { and, count, eq, inArray, isNotNull } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";

type Kind = (typeof favorites.$inferSelect)["kind"];

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  const add = (playerId: number, kind: Kind, codes: ReadonlyArray<number>) =>
    codes.length === 0
      ? Effect.void
      : db
          .insert(favorites)
          .values(codes.map((code) => ({ playerId, kind, code })))
          .onConflictDoNothing()
          .pipe(Effect.asVoid, Effect.orDie);

  const remove = (playerId: number, kind: Kind, codes: ReadonlyArray<number>) =>
    db
      .delete(favorites)
      .where(
        and(
          eq(favorites.playerId, playerId),
          eq(favorites.kind, kind),
          inArray(favorites.code, [...codes]),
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

  const list = Effect.fn("Favorites.list")((playerId: number) =>
    db.select().from(favorites).where(eq(favorites.playerId, playerId)).pipe(Effect.orDie),
  );

  /** How often the player has finished each song. */
  const playCounts = Effect.fn("Favorites.playCounts")((playerId: number) =>
    db
      .select({ songCode: plays.songCode, count: count() })
      .from(plays)
      .where(and(eq(plays.playerId, playerId), isNotNull(plays.completedAt)))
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
