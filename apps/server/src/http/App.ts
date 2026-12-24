import { Database } from "@sslo/database/Database";
import { sql } from "drizzle-orm";
import { Effect, flow, Layer } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { AppConfig } from "../AppConfig.ts";
import { OddsRoute } from "../cards/OddsPage.ts";
import { IdentityRoutes } from "../identity/IdentityRoutes.ts";
import { MemberPageRoutes } from "../identity/MemberPage.ts";
import { ResetPasswordRoutes } from "../identity/ResetPasswordPage.ts";
import { RankingRoute } from "../songs/RankingRoute.ts";
import { GameRoutes } from "./GameRoutes.ts";
import { InfoPages } from "./InfoPages.ts";

/** Load balancers use this to decide whether the server can take players. */
const HealthRoute = HttpRouter.add(
  "GET",
  "/health",
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* db.execute(sql`select 1`);
    return HttpServerResponse.text("ok");
  }).pipe(
    Effect.timeout("3 seconds"),
    Effect.catchCause((cause) =>
      Effect.as(
        Effect.logError("Health check failed", cause),
        HttpServerResponse.empty({ status: 503 }),
      ),
    ),
  ),
).pipe(Layer.provide(HttpRouter.disableLogger));

const Routes = Layer.mergeAll(
  HealthRoute,
  IdentityRoutes,
  InfoPages,
  MemberPageRoutes,
  OddsRoute,
  RankingRoute,
  ResetPasswordRoutes,
  ...GameRoutes,
);

/**
 * Addresses inside the patched game are padded with underscores to keep their original length, so /id____/token
 * means /id/token.
 */
const removePadding = <E, R>(app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  Effect.updateService(app, HttpServerRequest.HttpServerRequest, (request) =>
    request.modify({ url: request.url.replace(/^\/(version|cdn|queue|id|p)_+\//, "/$1/") }),
  );

export const App = Layer.unwrap(
  Effect.gen(function* () {
    const { trustedProxies } = yield* AppConfig;
    return HttpRouter.serve(Routes, {
      middleware: flow(removePadding, HttpMiddleware.xForwardedHeaders({ trustedProxies })),
    });
  }),
);
