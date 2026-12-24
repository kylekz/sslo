import { Cache, Context, Effect, Layer, Schema } from "effect";
import { RateLimiter } from "effect/persistence";
import { CallerNetwork } from "./CallerNetwork.ts";

/**
 * Each rule counts twice: for one network, which stops someone who guesses, and in total, which stops a large group of
 * them. A group can use up a total on purpose, so networks where the owner signed in before are not held to it.
 */
const RULES = {
  signIn: { perNetwork: 20, total: 300, window: "15 minutes" },
  /** Emails to one address. */
  email: { perNetwork: 5, total: 20, window: "1 hour" },
  /** Emails to anyone, which cost money and can get the sender blocked. */
  anyEmail: { perNetwork: 10, total: 100, window: "1 hour" },
  emailCode: { perNetwork: 5, total: 50, window: "15 minutes" },
} as const;

export type Rule = keyof typeof RULES;

export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()("TooManyAttempts", {}) {}

/** As a list, so no username can be made to look like the end of one key and the start of another. */
const keyOf = (...parts: ReadonlyArray<string>) => JSON.stringify(parts);

const make = Effect.gen(function* () {
  const limiter = yield* RateLimiter.RateLimiter;

  /** The networks where someone knew a member's password. */
  const known = yield* Cache.make({
    capacity: 10_000,
    timeToLive: "30 days",
    lookup: () => Effect.succeed(true),
  });

  const visitOf = (username: string) =>
    Effect.map(CallerNetwork, (network) => keyOf(username.toLowerCase(), network));

  /** Remembers that a member signed in from this network. */
  const remember = Effect.fn("Attempts.remember")(function* (username: string) {
    yield* Cache.set(known, yield* visitOf(username), true);
  });

  /** Fails once there were too many attempts on one subject, such as a username. The owner is the member it is about. */
  const count = Effect.fn("Attempts.count")(
    function* (rule: Rule, subject: string, owner?: string) {
      const { perNetwork, total, window } = RULES[rule];
      const about = subject.toLowerCase();
      // The network goes first, so requests that it stops do not count towards the total
      yield* limiter.consume({
        limit: perNetwork,
        window,
        key: keyOf(rule, about, yield* CallerNetwork),
        onExceeded: "fail",
      });
      if (owner !== undefined && (yield* Cache.has(known, yield* visitOf(owner)))) return;
      yield* limiter.consume({ limit: total, window, key: keyOf(rule, about), onExceeded: "fail" });
    },
    Effect.mapError(() => new TooManyAttempts()),
  );

  return { count, remember };
});

export class Attempts extends Context.Service<Attempts, Effect.Success<typeof make>>()(
  "@sslo/auth/Attempts",
) {
  static readonly layer = Layer.effect(Attempts, make);
}
