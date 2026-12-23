import { ActivityLog } from "@/lib/server/activityLog.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { GameTables } from "@/lib/server/gameTables.server";
import { Gifts } from "@/lib/server/gifts.server";
import { PlayerDirectory } from "@/lib/server/playerDirectory.server";
import { BunCrypto, BunServices } from "@effect/platform-bun";
import { Database } from "@sslo/database/Database";
import { memberships, players } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { Effect, Layer } from "effect";

/** The game's files are not in the repository, so tests only know one song. */
const GameTablesTest = Layer.succeed(GameTables, {
  releases: [],
  products: [],
  songNames: new Map([[1001, "Hi High"]]),
  cardPicture: () => undefined,
});

export const TestPanel = Layer.mergeAll(
  ContentEditor.layer,
  Gifts.layer,
  PlayerDirectory.layer,
).pipe(
  Layer.provideMerge(Layer.mergeAll(ActivityLog.layer, GameTablesTest)),
  Layer.provideMerge(Layer.effectDiscard(Database.migrate)),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

export const addAdmin = Effect.fnUntraced(function* (username: string) {
  const { db } = yield* Database;
  const [admin] = yield* db
    .insert(memberships)
    .values({ username, passwordHash: "unused", isAdmin: true })
    .returning({ id: memberships.id, username: memberships.username });
  return admin ?? (yield* Effect.die("insert returned nothing"));
});

export const addPlayer = Effect.fnUntraced(function* (
  nickname: string | null,
  values: Partial<typeof players.$inferInsert> = {},
) {
  const { db } = yield* Database;
  const [player] = yield* db
    .insert(players)
    .values({ nickname, ...values })
    .returning();
  return player ?? (yield* Effect.die("insert returned nothing"));
});

export const errorOf = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>,
) => Effect.map(Effect.flip(effect), (error) => error._tag);
