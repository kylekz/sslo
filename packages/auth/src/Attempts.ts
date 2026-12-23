import { Context, Effect, Layer, Schema } from "effect";
import { RateLimiter } from "effect/persistence";
import { CallerNetwork } from "./CallerNetwork.ts";

/**
 * Each rule counts twice: for one network, which stops someone who guesses, and in total, which stops a large group of
 * them. The totals are high, because a stranger must not be able to lock out the owner.
 */
const RULES = {
  signIn: { perNetwork: 20, total: 300, window: "15 minutes" },
  email: { perNetwork: 5, total: 20, window: "1 hour" },
  emailCode: { perNetwork: 5, total: 50, window: "15 minutes" },
} as const;

export type Rule = keyof typeof RULES;

export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()("TooManyAttempts", {}) {}

const make = Effect.gen(function* () {
  const limiter = yield* RateLimiter.RateLimiter;

  /** Fails once there were too many attempts on one subject, such as a username. */
  const count = Effect.fn("Attempts.count")(
    function* (rule: Rule, subject: string) {
      const { perNetwork, total, window } = RULES[rule];
      const key = `${rule}:${subject.toLowerCase()}`;
      // The network goes first, so requests that it stops do not count towards the total
      yield* limiter.consume({
        limit: perNetwork,
        window,
        key: `${key}:${yield* CallerNetwork}`,
        onExceeded: "fail",
      });
      yield* limiter.consume({ limit: total, window, key, onExceeded: "fail" });
    },
    Effect.mapError(() => new TooManyAttempts()),
  );

  return { count };
});

export class Attempts extends Context.Service<Attempts, Effect.Success<typeof make>>()(
  "@sslo/auth/Attempts",
) {
  static readonly layer = Layer.effect(Attempts, make);
}
