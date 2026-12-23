import { BunCrypto, BunServices } from "@effect/platform-bun";
import { PgClient } from "@effect/sql-pg";
import { AuthLayer } from "@sslo/auth/layer";
import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { AppConfig } from "../src/AppConfig.ts";
import { GameCode } from "../src/game/GameError.ts";
import { type GameResponse, GameServer } from "../src/game/GameServer.ts";
import { gameCalls } from "../src/gameCalls.ts";
import { GameServicesLive } from "../src/GameServices.ts";
import { Content } from "../src/http/Content.ts";
import { type Email, EmailSender } from "../src/identity/EmailSender.ts";
import { CatalogTest } from "./CatalogTest.ts";

const ADMIN_URL = process.env.DATABASE_URL ?? "postgres://sslo:sslo@127.0.0.1:5442/sslo";

/** A real Postgres database that only this test file uses, so row locks and constraints behave as in production. */
const DatabaseTest = Layer.unwrap(
  Effect.gen(function* () {
    const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
    const admin = <A, E>(use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E>) =>
      Effect.flatMap(SqlClient.SqlClient, use).pipe(
        Effect.provide(PgClient.layer({ url: Redacted.make(ADMIN_URL), maxConnections: 1 })),
        Effect.orDie,
      );
    yield* Effect.acquireRelease(
      admin((sql) => sql`create database ${sql(name)}`),
      () => admin((sql) => sql`drop database ${sql(name)} with (force)`),
    );
    const url = new URL(ADMIN_URL);
    url.pathname = `/${name}`;
    return Database.layerNoDeps.pipe(
      Layer.provide(PgClient.layer({ url: Redacted.make(url.href) })),
    );
  }),
);

export const GAME_KEY = "0".repeat(32);

const ConfigTest = Layer.succeed(AppConfig, {
  host: "127.0.0.1",
  port: 0,
  publicUrl: "http://game.test",
  contentRoot: "",
  gameKey: GAME_KEY,
  trustedProxies: [],
  tls: Option.none(),
  emailFrom: Option.none(),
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

/** Game files are not in the repository, so tests that need them use small stand-ins. */
const ContentTest = Layer.succeed(Content, {
  assetContext: { version: 1, context: {} },
  readJson: () => Effect.die("not available in tests"),
  find: () => undefined,
});

/** Real password hashing would only slow the tests down. */
const FastPasswords = Password.layer({
  algorithm: Kdf.argon2id({ memory: 8, passes: 1, parallelism: 1 }),
});

export const TestApp = GameServer.layer(gameCalls).pipe(
  Layer.provideMerge(GameServicesLive),
  Layer.provideMerge(Layer.mergeAll(CatalogTest, ContentTest, EmailTest)),
  Layer.provideMerge(AuthLayer),
  Layer.provideMerge(
    Layer.mergeAll(
      FastPasswords,
      RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
      Layer.effectDiscard(Database.migrate),
    ),
  ),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer, ConfigTest)),
);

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
  invoke: Schema.Tuple([Schema.Struct({ params: Schema.Tuple([Schema.String]) })]),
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
export const playSong = Effect.fnUntraced(function* (player: TestPlayer, score = 900_000) {
  const { musicID } = yield* resultOf(
    player.call("Game.stageStart", 1, 0, 0, false),
    Schema.Struct({ musicID: Schema.Int }),
  );
  yield* TestClock.adjust("60 seconds");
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
    0,
    0,
    0,
    0,
    "[]",
  );
});
