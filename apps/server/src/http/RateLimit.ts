import { CallerNetwork, networkOf } from "@sslo/auth/CallerNetwork";
import { Effect, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { RateLimiter } from "effect/persistence";

/**
 * Limits how many requests a network can make each minute to the routes it is provided to. It runs after routing, so
 * another spelling of an address cannot get around it.
 */
export const limitPerMinute = (
  name: string,
  limit: number,
  refusal: HttpServerResponse.HttpServerResponse = HttpServerResponse.empty({ status: 429 }),
) =>
  HttpRouter.middleware(
    Effect.gen(function* () {
      const limiter = yield* RateLimiter.RateLimiter;
      return (httpEffect) =>
        Effect.gen(function* () {
          const { remoteAddress } = yield* HttpServerRequest.HttpServerRequest;
          const network = Option.match(remoteAddress, {
            onNone: () => "unknown",
            onSome: networkOf,
          });
          yield* limiter.consume({
            limit,
            window: "1 minute",
            key: `${name}:${network}`,
            onExceeded: "fail",
          });
          return yield* Effect.provideService(httpEffect, CallerNetwork, network);
        }).pipe(Effect.catchTag("RateLimiterError", () => Effect.succeed(refusal)));
    }),
  ).layer;
