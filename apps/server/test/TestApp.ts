import { BunCrypto, BunServices } from "@effect/platform-bun";
import { PgClient } from "@effect/sql-pg";
import { Context, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { SqlClient } from "effect/sql";
import { AppConfig } from "../src/AppConfig.ts";
import { Database } from "../src/db/Database.ts";
import { GameServer, type GameResponse } from "../src/game/GameServer.ts";
import { gameCalls } from "../src/gameCalls.ts";
import { GameServices } from "../src/GameServices.ts";
import { Content } from "../src/http/Content.ts";
import { EmailSender, type Email } from "../src/identity/EmailSender.ts";
import { Tokens } from "../src/Tokens.ts";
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
    return Database.layerNoDeps.pipe(Layer.provide(PgClient.layer({ url: Redacted.make(url.href) })));
  }),
);

const ConfigTest = Layer.succeed(AppConfig, {
  host: "127.0.0.1",
  port: 0,
  publicUrl: "http://game.test",
  contentRoot: "",
  gameKey: "0".repeat(32),
  trustedProxies: [],
  tls: Option.none(),
  emailFrom: Option.none(),
});

/** The emails the server would have sent, newest last. */
export class Outbox extends Context.Service<Outbox, Ref.Ref<ReadonlyArray<Email>>>()("@sslo/server/test/Outbox") {
  static readonly layer = Layer.effect(Outbox, Ref.make<ReadonlyArray<Email>>([]));

  static readonly last = Effect.gen(function* () {
    const emails = yield* Ref.get(yield* Outbox);
    return emails.at(-1) ?? (yield* Effect.die("no email was sent"));
  });
}

const EmailTest = Layer.effect(
  EmailSender,
  Effect.map(Outbox, (outbox) => EmailSender.of({ send: (email) => Ref.update(outbox, (sent) => [...sent, email]) })),
).pipe(Layer.provideMerge(Outbox.layer));

/** Game files are not in the repository, so tests that need them use small stand-ins. */
const ContentTest = Layer.succeed(Content, {
  assetContext: { version: 1, context: {} },
  readJson: () => Effect.die("not available in tests"),
  find: () => undefined,
});

/** Real password hashing would only slow the tests down. */
const FastPasswords = Password.layer({ algorithm: Kdf.argon2id({ memory: 8, passes: 1, parallelism: 1 }) });

export const TestApp = GameServer.layer(gameCalls).pipe(
  Layer.provideMerge(GameServices),
  Layer.provideMerge(Layer.mergeAll(CatalogTest, ContentTest, EmailTest)),
  Layer.provideMerge(
    Layer.mergeAll(
      FastPasswords,
      Tokens.layer,
      RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
      Layer.effectDiscard(Database.migrate),
    ),
  ),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer, ConfigTest)),
);

/** Sends a call the way the game does. */
export const call = (name: string, ...params: ReadonlyArray<unknown>): Effect.Effect<GameResponse, never, GameServer> => {
  const [className = "", method = ""] = name.split(".");
  return Effect.flatMap(GameServer, (server) => server.handle({ class: className, method, params }));
};

const Guest = Schema.Struct({ userObjectID: Schema.Int, userID: Schema.String, localPassword: Schema.String });
const Login = Schema.Struct({ invoke: Schema.Tuple([Schema.Struct({ params: Schema.Tuple([Schema.String]) })]) });

/** A new guest that has not chosen a nickname. */
export const createGuest = Effect.flatMap(call("Account.createAuthentication"), ({ result }) =>
  Effect.orDie(Schema.decodeUnknownEffect(Guest)(result)),
);

export const login = (guest: typeof Guest.Type) => call("Account.login", 0, guest.userID, guest.localPassword, 2, "3.12.4", true);

/** Signs up, logs in, and returns a function that makes calls as that player. */
export const newPlayer = Effect.fnUntraced(function* (nickname: string) {
  const guest = yield* createGuest;
  yield* call("Account.createAccount", 0, guest.userID, guest.localPassword, nickname, 1, 2);
  const { invoke } = yield* Effect.orDie(Schema.decodeUnknownEffect(Login)(yield* login(guest)));
  const [token] = invoke[0].params;
  const id = guest.userObjectID;
  return { id, guest, token, call: (name: string, ...params: ReadonlyArray<unknown>) => call(name, id, token, ...params) };
});
