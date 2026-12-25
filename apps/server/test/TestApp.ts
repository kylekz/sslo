import { BunCrypto, BunServices } from "@effect/platform-bun";
import { AuthLayer } from "@sslo/auth/layer";
import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import type { Difficulty } from "@sslo/database/types";
import { eq } from "drizzle-orm";
import { Context, Effect, type FileSystem, Layer, Option, Ref, Schema } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { TestClock } from "effect/testing";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { AppConfig } from "../src/AppConfig.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import { LiveTables } from "../src/content/LiveTables.ts";
import { GameCode } from "../src/game/GameError.ts";
import { type GameResponse, GameServer } from "../src/game/GameServer.ts";
import { gameCalls } from "../src/gameCalls.ts";
import { GameServicesLive } from "../src/GameServices.ts";
import { Content } from "../src/http/Content.ts";
import { type Email, EmailSender } from "../src/identity/EmailSender.ts";
import { fillDatabase } from "../src/seed/fillDatabase.ts";
import { CatalogTest } from "./CatalogTest.ts";
import { LoadedDice } from "./LoadedDice.ts";
import { publishOriginal } from "./originalCatalog.ts";

export const GAME_KEY = "0".repeat(32);

export const ConfigTest = Layer.succeed(AppConfig, {
  host: "127.0.0.1",
  port: 0,
  publicUrl: "http://game.test",
  contentRoot: "",
  gameKey: GAME_KEY,
  trustedProxies: [],
  tls: Option.none(),
  emailFrom: Option.none(),
  testTools: false,
});

/** The emails the server would have sent, newest last. */
export class Outbox extends Context.Service<Outbox, Ref.Ref<ReadonlyArray<Email>>>()(
  "@sslo/server/test/Outbox",
) {
  static readonly layer = Layer.effect(Outbox, Ref.make<ReadonlyArray<Email>>([]));

  static readonly last = Effect.gen(function* () {
    const emails = yield* Ref.get(yield* Outbox);
    return emails.at(-1) ?? (yield* Effect.die("no email was sent"));
  });
}

const EmailTest = Layer.effect(
  EmailSender,
  Effect.map(Outbox, (outbox) =>
    EmailSender.of({ send: (email) => Ref.update(outbox, (sent) => [...sent, email]) }),
  ),
).pipe(Layer.provideMerge(Outbox.layer));

const REPOSITORY = join(import.meta.dirname, "../../..");

/** Game files are not in the repository, so tests that need them use small stand-ins. */
const ContentTest = Layer.succeed(Content, {
  assetContext: {
    version: 1,
    context: { CdnAddress: { file: "http://game.test/cdn/", version: 1 } },
  },
  silence: join(REPOSITORY, "packages/toolkit/stand-ins/silent.ogg"),
  find: () => undefined,
});

/** Real password hashing would only slow the tests down. */
const FastPasswords = Password.layer({
  algorithm: Kdf.argon2id({ memory: 8, passes: 1, parallelism: 1 }),
});

type GameFiles = AppConfig | FileSystem.FileSystem;

/** The whole server with some catalog, on a database of its own that `fill` puts the first publication into. */
const appWith = <E, F>(
  catalog: Layer.Layer<Catalog, E, GameFiles>,
  fill: Effect.Effect<void, F, GameFiles | Database>,
  changes: Partial<AppConfig["Service"]> = {},
) =>
  GameServer.layer(gameCalls).pipe(
    Layer.provideMerge(LiveTables.layer),
    Layer.provideMerge(GameServicesLive),
    Layer.provideMerge(Layer.mergeAll(catalog, ContentTest, EmailTest)),
    Layer.provideMerge(AuthLayer),
    Layer.provideMerge(
      Layer.mergeAll(
        FastPasswords,
        RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
        Layer.effectDiscard(Effect.andThen(Database.migrate, fill)),
      ),
    ),
    Layer.provideMerge(LoadedDice.layer),
    Layer.provideMerge(
      Layer.mergeAll(
        DatabaseTest,
        BunCrypto.layer,
        BunServices.layer,
        Layer.effect(
          AppConfig,
          Effect.map(AppConfig, (config) => AppConfig.of({ ...config, ...changes })),
        ).pipe(Layer.provide(ConfigTest)),
      ),
    ),
  );

export const TestApp = appWith(CatalogTest, publishOriginal);
/** The same with the shortcuts for development, which are off everywhere else. */
export const TestToolsApp = appWith(CatalogTest, publishOriginal, { testTools: true });

/** The original game instead of stand-ins. Its files are not in git, so only some computers can run this. */
export const RetailApp = appWith(Catalog.layer, fillDatabase("retail"), {
  contentRoot: REPOSITORY,
});
/** The same with everything we made, which also needs our pictures and music. */
export const CustomApp = appWith(Catalog.layer, fillDatabase("custom"), {
  contentRoot: REPOSITORY,
});
export const hasGameFiles = ["work/catalog", "content/dump/tables"].every((folder) =>
  existsSync(join(REPOSITORY, folder)),
);

export const hasCustomSeed = hasGameFiles && existsSync(join(REPOSITORY, "content/seed"));

/** Sends a call the way the game does. */
export const call = (
  name: string,
  ...params: ReadonlyArray<unknown>
): Effect.Effect<GameResponse, never, GameServer> => {
  const [className = "", method = ""] = name.split(".");
  return Effect.flatMap(GameServer, (server) =>
    server.handle({ class: className, method, params }),
  );
};

const Guest = Schema.Struct({
  userObjectID: Schema.Int,
  userID: Schema.String,
  localPassword: Schema.String,
});
const Login = Schema.Struct({
  /** The token comes first, and maybe something about gifts after it. */
  invoke: Schema.TupleWithRest(
    Schema.Tuple([Schema.Struct({ params: Schema.Tuple([Schema.String]) })]),
    [Schema.Unknown],
  ),
});

/** A new guest that has not chosen a nickname. */
export const createGuest = Effect.flatMap(call("Account.createAuthentication"), ({ result }) =>
  Effect.orDie(Schema.decodeUnknownEffect(Guest)(result)),
);

export const login = (guest: typeof Guest.Type) =>
  call("Account.login", 0, guest.userID, guest.localPassword, 2, "3.12.4", true);

/** Reads the session from a login, and returns a function that makes calls with it. */
export const playerFrom = Effect.fnUntraced(function* <E, R>(
  loggedIn: Effect.Effect<GameResponse, E, R>,
  id: number,
) {
  const { invoke } = yield* Effect.orDie(Schema.decodeUnknownEffect(Login)(yield* loggedIn));
  const [token] = invoke[0].params;
  return {
    id,
    token,
    call: (name: string, ...params: ReadonlyArray<unknown>) => call(name, id, token, ...params),
  };
});

const enter = (guest: typeof Guest.Type) => playerFrom(login(guest), guest.userObjectID);

/** Signs up, logs in, and returns a function that makes calls as that player. */
export const newPlayer = Effect.fnUntraced(function* (nickname: string) {
  const guest = yield* createGuest;
  yield* call("Account.createAccount", 0, guest.userID, guest.localPassword, nickname, 1, 2);
  return { ...(yield* enter(guest)), guest, relogin: enter(guest) };
});

export type TestPlayer = Effect.Success<ReturnType<typeof enter>>;

export const getPlayer = Effect.fnUntraced(function* (id: number) {
  const { db } = yield* Database;
  const [player] = yield* db.select().from(players).where(eq(players.id, id));
  return player ?? (yield* Effect.die("no such player"));
});

export const setPlayer = Effect.fnUntraced(function* (
  id: number,
  values: Partial<typeof players.$inferInsert>,
) {
  const { db } = yield* Database;
  yield* db.update(players).set(values).where(eq(players.id, id));
});

export const codeOf = <E, R>(response: Effect.Effect<GameResponse, E, R>) =>
  Effect.map(response, ({ code }) => code);

/** Makes a call that has to succeed, and reads its result. */
export const resultOf = <A, I, E, R>(
  response: Effect.Effect<GameResponse, E, R>,
  schema: Schema.Codec<A, I>,
) =>
  Effect.flatMap(response, ({ code, result }) =>
    code === GameCode.Ok
      ? Schema.decodeUnknownEffect(schema)(result)
      : Effect.die(`refused with ${code}`),
  );

export const RewardList = Schema.Array(
  Schema.Struct({
    tag: Schema.String,
    item: Schema.Int,
    quantity: Schema.Int,
    context: Schema.Array(Schema.Unknown),
  }),
);

/** Plays the test song from start to finish. The clock moves on by its length. */
export const playSong = Effect.fnUntraced(function* (
  player: TestPlayer,
  {
    score = 900_000,
    difficulty = 0,
    eventItems = 0,
    seconds = 60,
  }: { score?: number; difficulty?: Difficulty; eventItems?: number; seconds?: number } = {},
) {
  const { musicID } = yield* resultOf(
    player.call("Game.stageStart", 1, difficulty, 0, false),
    Schema.Struct({ musicID: Schema.Int }),
  );
  yield* TestClock.adjust(`${seconds} seconds`);
  return yield* player.call(
    "Game.stageComplete",
    musicID,
    score,
    0,
    0,
    0,
    100,
    100,
    0,
    false,
    eventItems,
    0,
    0,
    0,
    "[]",
  );
});
