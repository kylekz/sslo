import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { GameCode } from "../src/game/GameError.ts";
import { codeOf, getPlayer, newPlayer, TestApp, TestToolsApp } from "./TestApp.ts";

layer(TestApp)("Test tools, on a real server", (it) => {
  it.effect("give nothing", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      const before = (yield* getPlayer(player.id)).diamonds;
      const code = yield* codeOf(player.call("Test.grantDiamonds", 1000));
      assert.strictEqual(code, GameCode.Generic);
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
});
