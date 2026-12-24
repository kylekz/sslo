import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { Dice } from "../src/Dice.ts";
import { EVEN_POWER_UP } from "./CatalogTest.ts";
import { LoadedDice } from "./LoadedDice.ts";
import { newPlayer, resultOf, TestApp, type TestPlayer } from "./TestApp.ts";

const PREMIUM_30 = 0;
const NORMAL_5 = 5;

const PackReply = Schema.Tuple([
  Schema.Struct({
    context: Schema.Array(
      Schema.Struct({ cardID: Schema.Int, grade: Schema.Int, isPrism: Schema.Boolean }),
    ),
  }),
]);

const buy = (player: TestPlayer, pack: number) =>
  Effect.map(
    resultOf(player.call("Store.buyCardPack", pack), PackReply),
    ([{ context }]) => context,
  );

layer(TestApp)("Chance", (it) => {
  it.effect("never picks what has no chance, and always what is certain", () =>
    Effect.gen(function* () {
      const dice = yield* Dice;
      const options = [
        { name: "never", weight: 0 },
        { name: "always", weight: 0.5 },
        { name: "neither", weight: 0 },
      ];
      for (const share of [0, 0.5, 0.9999]) {
        yield* LoadedDice.always(share);
        const { name } = yield* dice.pick(options, ({ weight }) => weight);
        assert.strictEqual(name, "always");
        assert.isFalse(yield* dice.succeeds(0));
        assert.isTrue(yield* dice.succeeds(100));
      }
    }),
  );

  it.effect("gives each grade its share of 75, 20, 4.5 and 0.5 percent", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      const grades = [0.7499, 0.7501, 0.9501, 0.9949, 0.9951];
      const [notPrism, firstCard] = [0.0501, 0];
      yield* LoadedDice.next(...grades.flatMap((grade) => [grade, notPrism, firstCard]));
      assert.deepStrictEqual(
        (yield* buy(player, NORMAL_5)).map(({ grade }) => grade),
        [GRADE.C, GRADE.B, GRADE.A, GRADE.A, GRADE.S],
      );
    }),
  );

  it.effect("makes five percent of the cards prism cards", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      const prisms = [0, 0.0499, 0.0501, 0.5, 0.9999];
      yield* LoadedDice.next(...prisms.flatMap((prism) => [0, prism, 0]));
      assert.deepStrictEqual(yield* buy(player, NORMAL_5), [
        { cardID: 1101, grade: GRADE.C, isPrism: true },
        { cardID: 1101, grade: GRADE.C, isPrism: true },
        { cardID: 1001, grade: GRADE.C, isPrism: false },
        { cardID: 1001, grade: GRADE.C, isPrism: false },
        { cardID: 1001, grade: GRADE.C, isPrism: false },
      ]);
    }),
  );

  it.effect("keeps the promise of a pack without any luck, and only that", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      yield* LoadedDice.always(0);
      const grades = (yield* buy(player, PREMIUM_30)).map(({ grade }) => grade);
      assert.strictEqual(grades.filter((grade) => grade === GRADE.R).length, 1);
      assert.strictEqual(grades.filter((grade) => grade === GRADE.B).length, 29);
    }),
  );

  it.effect("raises a card exactly as often as its material says", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      const [target, ...materials] = yield* (yield* Cards).create(player.id, [
        { cardCode: 1001, grade: GRADE.C, level: 1 },
        { cardCode: EVEN_POWER_UP, grade: GRADE.C, level: 1 },
        { cardCode: EVEN_POWER_UP, grade: GRADE.C, level: 1 },
      ]);
      yield* LoadedDice.next(0.4999, 0.5);
      const { intensifyResult, card } = yield* resultOf(
        player.call(
          "CardInventory.intensify",
          target?.id,
          JSON.stringify(materials.map(({ id }) => id)),
          1,
          1,
        ),
        Schema.Struct({
          intensifyResult: Schema.Array(Schema.Int),
          card: Schema.Struct({ level: Schema.Int }),
        }),
      );
      assert.deepStrictEqual(intensifyResult, [0, 1]);
      assert.strictEqual(card.level, 2);
    }),
  );
});
