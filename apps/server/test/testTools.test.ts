import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { GameCode } from "../src/game/GameError.ts";
import { codeOf, getPlayer, newPlayer, RewardList, TestApp, TestToolsApp } from "./TestApp.ts";

layer(TestApp)("Test tools, on a real server", (it) => {
  it.effect("give nothing", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      const before = (yield* getPlayer(player.id)).diamonds;
      for (const [name, ...values] of [
        ["Test.grantDiamonds", 1000],
        ["Test.grantCard", 1001, GRADE.R],
      ] as const)
        assert.strictEqual(yield* codeOf(player.call(name, ...values)), GameCode.Generic, name);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, before);
    }),
  );
});

layer(TestToolsApp)("Test tools, for development", (it) => {
  it.effect("give the diamonds that were asked for, within reason", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Chuu");
      const before = (yield* getPlayer(player.id)).diamonds;
      const grant = (amount: number) => codeOf(player.call("Test.grantDiamonds", amount));
      assert.strictEqual(yield* grant(1000), GameCode.Ok);
      for (const amount of [0, -1000, 1_000_001])
        assert.strictEqual(yield* grant(amount), GameCode.Generic);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, before + 1000);
    }),
  );

  it.effect("give any card that the game knows, in the grade that was asked for", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("GoWon");
      const grant = (code: number, grade: number) => player.call("Test.grantCard", code, grade);
      const [reward] = yield* Schema.decodeUnknownEffect(RewardList)(
        (yield* grant(1001, GRADE.R)).result,
      );
      assert.strictEqual(reward?.quantity, 1);
      const cards = yield* (yield* Cards).list(player.id);
      assert.isTrue(cards.some((card) => card.cardCode === 1001 && card.grade === GRADE.R));
      assert.strictEqual(yield* codeOf(grant(999_999, GRADE.R)), GameCode.Generic);
      assert.strictEqual(yield* codeOf(grant(1001, 5)), GameCode.Generic);
    }),
  );
});
