import { Context, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";

/** Odds are scaled to whole numbers, because the secure generator only makes those. */
const SCALE = 10_000;

const make = Effect.gen(function* () {
  const { intBetween } = yield* SecureRandom.SecureRandom;

  /** Picks one option, each as likely as its weight. */
  const pick = Effect.fnUntraced(function* <A>(
    options: ReadonlyArray<A>,
    weightOf: (option: A) => number,
  ) {
    const weights = options.map((option) => Math.round(weightOf(option) * SCALE));
    let ticket = yield* intBetween(
      0,
      weights.reduce((sum, weight) => sum + weight, 0),
      { halfOpen: true },
    );
    for (const [index, option] of options.entries()) {
      ticket -= weights[index] ?? 0;
      if (ticket < 0) return option;
    }
    return yield* Effect.die("nothing to pick from");
  });

  const succeeds = (percent: number) =>
    Effect.map(
      intBetween(0, 100 * SCALE, { halfOpen: true }),
      (ticket) => ticket < Math.round(percent * SCALE),
    );

  return { pick, succeeds, between: (min: number, max: number) => intBetween(min, max) };
});

/** Every random result in the game. Players cannot predict it, unlike with an ordinary generator. */
export class Dice extends Context.Service<Dice, Effect.Success<typeof make>>()(
  "@sslo/server/Dice",
) {
  static readonly layer = Layer.effect(Dice, make);
}
