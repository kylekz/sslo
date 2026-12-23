import { Context, Option, Result } from "effect";
import { IpNetwork, NetAddress } from "effect/net";

/** The network a request came from. Limits count by this, so one attacker cannot use up another player's attempts. */
export const CallerNetwork = Context.Reference<string>("@sslo/auth/CallerNetwork", {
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
