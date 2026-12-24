import { BunCrypto, BunHttpServer, BunRuntime, BunServices } from "@effect/platform-bun";
import { AuthLayer, PasswordHashing } from "@sslo/auth/layer";
import { Database } from "@sslo/database/Database";
import { Effect, Layer, Option } from "effect";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "./AppConfig.ts";
import { Catalog } from "./catalog/Catalog.ts";
import { CleanupLive } from "./Cleanup.ts";
import { LiveContent } from "./content/LiveContent.ts";
import { LiveTables } from "./content/LiveTables.ts";
import { GameServer } from "./game/GameServer.ts";
import { gameCalls } from "./gameCalls.ts";
import { GameServicesLive } from "./GameServices.ts";
import { App } from "./http/App.ts";
import { Content } from "./http/Content.ts";
import { EmailSender } from "./identity/EmailSender.ts";
import { ObservabilityLive } from "./Observability.ts";
import { fillDatabase } from "./seed/fillDatabase.ts";

/** In bytes. The longest request the game makes is a list of all cards a player owns, at a tenth of this. */
const LARGEST_REQUEST = 256 * 1024;

/** Closes connections that stopped in the middle of a request or a download. The game itself waits up to a minute. */
const IDLE_SECONDS = 60;

const HttpServerLive = Layer.unwrap(
  Effect.gen(function* () {
    const { host, port, tls } = yield* AppConfig;
    const encryption = Option.match(tls, {
      onNone: () => ({}),
      onSome: ({ certFile, keyFile }) => ({
        tls: { cert: Bun.file(certFile), key: Bun.file(keyFile) },
      }),
    });
    return BunHttpServer.layer({
      hostname: host,
      port,
      maxRequestBodySize: LARGEST_REQUEST,
      idleTimeout: IDLE_SECONDS,
      ...encryption,
    });
  }),
);

const Main = Layer.mergeAll(App, CleanupLive, LiveContent.refresh).pipe(
  Layer.provide(GameServer.layer(gameCalls)),
  Layer.provide(HttpServerLive),
  Layer.provide(LiveTables.layer),
  Layer.provide(GameServicesLive),
  Layer.provide([Catalog.layer, Content.layer, EmailSender.layer]),
  Layer.provide(AuthLayer),
  Layer.provide([
    PasswordHashing,
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    Layer.effectDiscard(
      Effect.gen(function* () {
        const { seed } = yield* AppConfig;
        yield* Database.migrate;
        yield* fillDatabase(seed);
      }),
    ),
  ]),
  Layer.provide([Database.layer, BunCrypto.layer, BunServices.layer, AppConfig.layer]),
  Layer.provide(ObservabilityLive),
);

BunRuntime.runMain(Layer.launch(Main));
