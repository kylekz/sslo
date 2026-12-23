import { customPictureHash } from "@sslo/content/customThemes";
import { Effect, Layer, Option, Schema } from "effect";
import { Cipher } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpRouter, type HttpServerRequest, HttpServerResponse } from "effect/http";
import { AppConfig } from "../AppConfig.ts";
import { LiveTables } from "../content/LiveTables.ts";
import { GameRequest, GameServer } from "../game/GameServer.ts";
import { CustomThemes } from "../themes/CustomThemes.ts";
import { Content } from "./Content.ts";
import { limitPerMinute } from "./RateLimit.ts";

const badRequest = HttpServerResponse.empty({ status: 400 });

/** The first file the game fetches. It decides which server the rest of the session talks to. */
const manifest = (publicUrl: string, version: string) => ({
  ActiveVersion_Android: version,
  ActiveVersion_IOS: version,
  ServerUrl: `${publicUrl}/api`,
  /** Raising this makes the game show its terms screen again. */
  TermsVersion: "1",
  MusicRankServerUrl: `${publicUrl}/ranking/`,
  /** Tells the client our replies are plain JSON. HTTPS is what protects them. */
  Cryption: "0",
  OfferwallSuffix: "",
  /** Any value here puts the game into maintenance mode. */
  MaintenanceUrl: "",
  ProbabilityUrl: `${publicUrl}/odds`,
  DateOfBirth: "0",
  TesterIp: [],
  TitleBackgroundUrl: "",
  TitleBackgroundCount: "0",
  TitleBackgroundVideoUrl: "",
  DalcomAccountDev: "0",
  AssetLoadingVersion: "1",
});

const ManifestRoute = HttpRouter.add(
  "GET",
  "/version/:environment/manifest/:file",
  Effect.gen(function* () {
    const { publicUrl } = yield* AppConfig;
    const { file = "" } = yield* HttpRouter.params;
    return HttpServerResponse.jsonUnsafe(manifest(publicUrl, file.replace(/\.txt$/, "")));
  }),
);

const decodeRequest = Schema.decodeUnknownEffect(Schema.fromJsonString(GameRequest));

/** The game server logs each call by name, which says more than the address they all share. */
const ApiRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const { gameKey } = yield* AppConfig;
    const cipher = yield* Cipher.Cipher;
    const game = yield* GameServer;
    const key = yield* Cipher.key(Cipher.aes256Cbc, new TextEncoder().encode(gameKey));

    /** The game sends its initialisation vector as 16 plain letters in a header. */
    const decrypt = Effect.fnUntraced(function* (iv: string, body: string) {
      const bytes = yield* Effect.fromResult(Base64.decode(body));
      return new TextDecoder().decode(
        yield* cipher.decrypt(key, bytes, { iv: new TextEncoder().encode(iv) }),
      );
    });

    yield* router.add(
      "POST",
      "/api",
      Effect.fnUntraced(
        function* (request: HttpServerRequest.HttpServerRequest) {
          const iv = request.headers["x-superstar-aes-iv"];
          const body = yield* request.text;
          const call = yield* decodeRequest(iv === undefined ? body : yield* decrypt(iv, body));
          return HttpServerResponse.jsonUnsafe(yield* game.handle(call));
        },
        Effect.catch((error) =>
          Effect.as(Effect.logWarning("Unreadable game request", error), badRequest),
        ),
      ),
    );
  }),
).pipe(Layer.provide([HttpRouter.disableLogger, limitPerMinute("api", 600)]));

/** Files never change under the same address, because the game asks for a new version number when they do. */
const FOREVER = "public, max-age=31536000, immutable";

const ContentRoute = HttpRouter.add(
  "GET",
  "/cdn/*",
  Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
    const content = yield* Content;
    const path = Option.liftThrowable(decodeURI)(
      request.url.replace(/^\/cdn/, "").replace(/\?.*$/, ""),
    );
    const file = Option.flatMapNullishOr(path, content.find);
    if (Option.isNone(file)) return HttpServerResponse.empty({ status: 404 });
    return yield* HttpServerResponse.file(file.value, { headers: { "cache-control": FOREVER } });
  }),
);

/** Tables that the admin panel changed. Each publication has its own address. */
const LiveTableRoute = HttpRouter.add(
  "GET",
  "/cdn/tables/r:revision/:name",
  Effect.gen(function* () {
    const { revision = "", name = "" } = yield* HttpRouter.params;
    const file = yield* (yield* LiveTables).file(Number.parseInt(revision, 10), name);
    return file === undefined
      ? HttpServerResponse.empty({ status: 404 })
      : HttpServerResponse.uint8Array(file, { headers: { "cache-control": FOREVER } });
  }),
);

/** Pictures of themes from the admin panel. */
const CustomPictureRoute = HttpRouter.add(
  "GET",
  "/cdn/custom/:name",
  Effect.gen(function* () {
    const { name = "" } = yield* HttpRouter.params;
    const hash = customPictureHash(`/custom/${name}`);
    const png = hash && (yield* (yield* CustomThemes).picture(hash));
    return png
      ? HttpServerResponse.uint8Array(png, {
          contentType: "image/png",
          headers: { "cache-control": FOREVER },
        })
      : HttpServerResponse.empty({ status: 404 });
  }),
);

/** There is never a queue, but the login button only works after asking. */
const QueueRoute = HttpRouter.add(
  "*",
  "/queue/*",
  HttpServerResponse.jsonUnsafe({ id: 1, wait_milliseconds: 0, count: 0 }),
);

export const GameRoutes = [
  ManifestRoute,
  ApiRoute,
  LiveTableRoute,
  CustomPictureRoute,
  ContentRoute,
  QueueRoute,
] as const;
