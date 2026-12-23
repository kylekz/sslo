import { sql } from "drizzle-orm";
import { Effect, flow, Layer, Option } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "../AppConfig.ts";
import { OddsRoute } from "../cards/OddsPage.ts";
import { Database } from "../db/Database.ts";
import { IdentityRoutes } from "../identity/IdentityRoutes.ts";
import { MemberPageRoutes } from "../identity/MemberPage.ts";
import { ResetPasswordRoutes } from "../identity/ResetPasswordPage.ts";
import { RankingRoute } from "../songs/RankingRoute.ts";
import { GameRoutes } from "./GameRoutes.ts";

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
      Effect.as(Effect.logError("Health check failed", cause), HttpServerResponse.empty({ status: 503 })),
    ),
  ),
).pipe(Layer.provide(HttpRouter.disableLogger));

export const Routes = Layer.mergeAll(HealthRoute, IdentityRoutes, MemberPageRoutes, OddsRoute, RankingRoute, ...ResetPasswordRoutes, ...GameRoutes);

/**
 * Addresses inside the patched game are padded with underscores to keep their original length, so /id____/token
 * means /id/token.
 */
const removePadding = <E, R>(app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  Effect.updateService(app, HttpServerRequest.HttpServerRequest, (request) =>
    request.modify({ url: request.url.replace(/^\/(version|cdn|queue|id)_+\//, "/$1/") }),
  );

/** Enough for a phone downloading the whole game, and too little to try many passwords or create many accounts. */
const LIMITS = [
  { prefix: "/member/", limit: 20, window: "1 minute" },
  { prefix: "/id/", limit: 60, window: "1 minute" },
  { prefix: "/api", limit: 600, window: "1 minute" },
] as const;

const limitByAddress = Effect.gen(function* () {
  const limiter = yield* RateLimiter.RateLimiter;
  return <E, R>(app: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
    Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) => {
      const rule = LIMITS.find(({ prefix }) => request.url.startsWith(prefix));
      if (rule === undefined) return app;
      const address = Option.getOrElse(request.remoteAddress, () => "unknown");
      return limiter
        .consume({ limit: rule.limit, window: rule.window, key: `${rule.prefix}:${address}`, onExceeded: "fail" })
        .pipe(
          Effect.andThen(app),
          Effect.catchTag("RateLimiterError", () => Effect.succeed(HttpServerResponse.empty({ status: 429 }))),
        );
    });
});

export const App = Layer.unwrap(
  Effect.gen(function* () {
    const { trustedProxies } = yield* AppConfig;
    const limit = yield* limitByAddress;
    return HttpRouter.serve(Routes, {
      middleware: flow(limit, removePadding, HttpMiddleware.xForwardedHeaders({ trustedProxies })),
    });
  }),
);
