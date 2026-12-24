import { Database } from "@sslo/database/Database";
import { collectibles } from "@sslo/database/schema";
import { and, eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";

export type Collectible = typeof collectibles.$inferSelect;
export type CollectibleKind = Collectible["kind"];

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  const list = Effect.fn("Collectibles.list")((playerId: number, kind: CollectibleKind) =>
    db
      .select()
      .from(collectibles)
      .where(and(eq(collectibles.playerId, playerId), eq(collectibles.kind, kind)))
      .orderBy(collectibles.code)
      .pipe(Effect.orDie),
  );

  const owns = Effect.fn("Collectibles.owns")(function* (
    playerId: number,
    kind: CollectibleKind,
    code: number,
  ) {
    return (yield* list(playerId, kind)).some((owned) => owned.code === code);
  });

  /** Returns the ones that are new to the player. */
  const add = Effect.fn("Collectibles.add")(
    (playerId: number, kind: CollectibleKind, codes: ReadonlyArray<number>) =>
      db
        .insert(collectibles)
        .values(codes.map((code) => ({ playerId, kind, code })))
        .onConflictDoNothing()
        .returning()
        .pipe(Effect.orDie),
  );

  return { list, owns, add };
});

/** Things a player owns at most once: artist packs, wallpapers and profile pictures. */
export class Collectibles extends Context.Service<Collectibles, Effect.Success<typeof make>>()(
  "@sslo/server/profile/Collectibles",
) {
  static readonly layer = Layer.effect(Collectibles, make);
}
