import { BunCrypto, BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun";
import { Config, Effect, Layer, Logger, Option } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "./AppConfig.ts";
import { Database } from "./db/Database.ts";
import { GameServer } from "./game/GameServer.ts";
import { gameCalls } from "./gameCalls.ts";
import { App } from "./http/App.ts";
import { Content } from "./http/Content.ts";
import { EmailSender } from "./identity/EmailSender.ts";
import { Memberships } from "./identity/Memberships.ts";
import { Players } from "./players/Players.ts";
import { Sessions } from "./players/Sessions.ts";
import { Tokens } from "./Tokens.ts";

const HttpServerLive = Layer.unwrap(
  Effect.gen(function* () {
    const { host, port, tls } = yield* AppConfig;
    const encryption = Option.match(tls, {
      onNone: () => ({}),
      onSome: ({ certFile, keyFile }) => ({ tls: { cert: Bun.file(certFile), key: Bun.file(keyFile) } }),
    });
    return BunHttpServer.layer({ hostname: host, port, ...encryption });
  }),
);

/** Readable lines while developing, and one JSON object per line for log collectors in production. */
const LoggerLive = Layer.unwrap(
  Effect.map(Config.String("NODE_ENV").pipe(Config.withDefault("development")), (environment) =>
    Logger.layer([environment === "production" ? Logger.consoleJson : Logger.consolePretty()]),
  ),
);

const Main = App.pipe(
  Layer.provide(GameServer.layer(gameCalls)),
  Layer.provide(HttpServerLive),
  Layer.provide(Memberships.layer),
  Layer.provide([Players.layer, Sessions.layer, EmailSender.layer, Content.layer]),
  Layer.provide([
    Password.layer({ algorithm: Kdf.argon2id() }),
    Tokens.layer,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    Layer.effectDiscard(Database.migrate),
  ]),
  Layer.provide([Database.layer, BunCrypto.layer, BunServices.layer, AppConfig.layer]),
  Layer.provide(LoggerLive),
);

BunRuntime.runMain(Layer.launch(Main));
