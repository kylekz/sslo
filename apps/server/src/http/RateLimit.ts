import { Context, Effect, Option, Result } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { IpNetwork, NetAddress } from "effect/net";
import { RateLimiter } from "effect/persistence";

/** The network a request came from. Limits count by this, so one attacker cannot use up another player's attempts. */
export const CallerNetwork = Context.Reference<string>("@sslo/server/http/CallerNetwork", {
  defaultValue: () => "local",
});

/** Providers hand out a whole /64 network of IPv6 addresses to one customer, so those count as one. */
export const networkOf = (address: string): string =>
  Result.match(NetAddress.ipv6FromString(address), {
    onFailure: () => address,
    onSuccess: (ip) =>
      Option.match(NetAddress.fromIpv4Mapped(ip), {
        onNone: () => IpNetwork.format(IpNetwork.fromAddressUnsafe(ip, 64)),
        onSome: NetAddress.formatIp,
      }),
  });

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
