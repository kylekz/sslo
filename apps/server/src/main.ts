import { BunCrypto, BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect, Layer, Option } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "./AppConfig.ts";
import { Catalog } from "./catalog/Catalog.ts";
import { CleanupLive } from "./Cleanup.ts";
import { Database } from "./db/Database.ts";
import { Wallet } from "./economy/Wallet.ts";
import { GameServer } from "./game/GameServer.ts";
import { gameCalls } from "./gameCalls.ts";
import { App } from "./http/App.ts";
import { Content } from "./http/Content.ts";
import { EmailSender } from "./identity/EmailSender.ts";
import { Memberships } from "./identity/Memberships.ts";
import { ObservabilityLive } from "./Observability.ts";
import { Players } from "./players/Players.ts";
import { Sessions } from "./players/Sessions.ts";
import { Songs } from "./songs/Songs.ts";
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

const Main = Layer.merge(App, CleanupLive).pipe(
  Layer.provide(GameServer.layer(gameCalls)),
  Layer.provide(HttpServerLive),
  Layer.provide([Memberships.layer, Songs.layer]),
  Layer.provide([Wallet.layer, Catalog.layer]),
  Layer.provide([Players.layer, Sessions.layer, EmailSender.layer, Content.layer]),
  Layer.provide([
    Password.layer({ algorithm: Kdf.argon2id() }),
    Tokens.layer,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    Layer.effectDiscard(Database.migrate),
  ]),
  Layer.provide([Database.layer, BunCrypto.layer, BunServices.layer, AppConfig.layer]),
  Layer.provide(ObservabilityLive),
);

BunRuntime.runMain(Layer.launch(Main));
