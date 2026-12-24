import { Context, Effect, Layer, Ref } from "effect";
import { SecureRandom } from "effect/crypto";

const forever = function* (share: number) {
  while (true) yield share;
};

/**
 * Decides the next random numbers, each as a share of its range from 0 up to, but not including, 1. The game's own odds
 * still turn them into a result. Once they are used up, chance decides again.
 */
export class LoadedDice extends Context.Service<LoadedDice, Ref.Ref<Iterator<number>>>()(
  "@sslo/server/test/LoadedDice",
) {
  static readonly next = (...shares: ReadonlyArray<number>) => LoadedDice.load(shares.values());
  static readonly always = (share: number) => LoadedDice.load(forever(share));

  private static readonly load = (shares: Iterator<number>) =>
    Effect.flatMap(LoadedDice, (dice) => Ref.set(dice, shares));

  static readonly layer = Layer.effect(
    SecureRandom.SecureRandom,
    Effect.gen(function* () {
      const real = yield* SecureRandom.SecureRandom;
      const dice = yield* LoadedDice;
      return SecureRandom.SecureRandom.of({
        ...real,
        intBetween: Effect.fnUntraced(function* (min, max, options) {
          const { value, done } = (yield* Ref.get(dice)).next();
          if (done === true) return yield* real.intBetween(min, max, options);
          return min + Math.floor(value * (max - min + (options?.halfOpen === true ? 0 : 1)));
        }),
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(LoadedDice, Ref.make<Iterator<number>>([].values()))));
}
