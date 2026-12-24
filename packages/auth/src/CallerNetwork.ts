import { Config, Context, Option, Result, Schema } from "effect";
import { IpNetwork, NetAddress } from "effect/net";

/** The network a request came from. Limits count by this, so one attacker cannot use up another player's attempts. */
export const CallerNetwork = Context.Reference<string>("@sslo/auth/CallerNetwork", {
  defaultValue: () => "local",
});

/** Networks of the proxies in front of a server, such as 10.0.0.0/8. Only their X-Forwarded headers are believed. */
export const TrustedProxies = Config.Array(Schema.String, "TRUSTED_PROXIES").pipe(
  Config.map((networks) => networks.map(IpNetwork.fromStringUnsafe)),
  Config.withDefault([]),
);

/** Some proxies add the port. */
const parseAddress = (text: string) =>
  NetAddress.ipFromString(text).pipe(
    Result.orElse(() =>
      Result.map(NetAddress.inetAddressFromString(text), ({ address }) => address),
    ),
    Result.map((address: NetAddress.IpAddress) => NetAddress.toCanonical(address)),
  );

/**
 * The address of the browser behind our proxies. Each proxy adds the address it was called from to the end of
 * X-Forwarded-For, and anything before that could be made up.
 */
export const clientAddress = (
  peer: string,
  forwardedFor: string | undefined,
  trustedProxies: ReadonlyArray<IpNetwork.IpNetwork>,
): string => {
  let client = peer;
  for (const hop of [...(forwardedFor?.split(",") ?? []), peer].toReversed()) {
    const address = Result.getOrUndefined(parseAddress(hop.trim()));
    if (address === undefined) return client;
    client = NetAddress.formatIp(address);
    if (!trustedProxies.some((network) => IpNetwork.contains(network, address))) return client;
  }
  return client;
};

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
