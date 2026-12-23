import { ActivityLog } from "@/lib/server/activityLog.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { GameTables } from "@/lib/server/gameTables.server";
import { Gifts } from "@/lib/server/gifts.server";
import { Pictures } from "@/lib/server/pictures.server";
import { PlayerDirectory } from "@/lib/server/playerDirectory.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { BunCrypto, BunServices } from "@effect/platform-bun";
import { Database } from "@sslo/database/Database";
import { cardDesigns, memberships, players, themeReleases, themes } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { Effect, Layer } from "effect";

/** The game's files are not in the repository, so tests only know one song. */
const GameTablesTest = Layer.succeed(GameTables, {
  groups: [
    {
      code: 1001,
      name: "[+ +]",
      members: [
        { code: 1001, name: "HeeJin" },
        { code: 1002, name: "HyunJin" },
      ],
    },
  ],
  products: [],
  songNames: new Map([[1001, "Hi High"]]),
  gameFile: () => undefined,
});

export const TestPanel = Layer.mergeAll(
  ContentEditor.layer,
  Gifts.layer,
  PlayerDirectory.layer,
  ThemeLibrary.layer.pipe(Layer.provide(Pictures.layer)),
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

/** A theme of the original game with one card, as the server copies it from the game's files. */
export const addOriginalTheme = Effect.fnUntraced(function* (code: number) {
  const { db } = yield* Database;
  yield* db
    .insert(themeReleases)
    .values({ id: code, tenOffer: 1, oneOffer: 2, publishedAt: new Date(0) });
  yield* db.insert(themes).values({
    code,
    releaseId: code,
    name: `Theme ${code}`,
    groupCode: 1001,
    smallName: "/small.png",
    largeName: "/large.png",
  });
  yield* db.insert(cardDesigns).values({
    code,
    themeCode: code,
    memberCode: 1001,
    isPrism: false,
    smallPicture: "/small.png",
    largePicture: "/large.png",
  });
});

export const errorOf = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>,
) => Effect.map(Effect.flip(effect), (error) => error._tag);
