import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { GameCode } from "../src/game/GameError.ts";
import { call, createGuest, login, newPlayer, TestApp } from "./TestApp.ts";

layer(TestApp)("Accounts", (it) => {
  it.effect("asks for a nickname before the first login", () =>
    Effect.gen(function* () {
      const guest = yield* createGuest;
      assert.strictEqual((yield* login(guest)).code, GameCode.PlayerNotNamed);
    }),
  );

  it.effect("refuses a nickname that is taken, in any case, or not allowed", () =>
    Effect.gen(function* () {
      yield* newPlayer("Yves");
      const other = yield* createGuest;
      const rename = (nickname: string) =>
        call("Account.createAccount", 0, other.userID, other.localPassword, nickname, 1, 2);
      assert.strictEqual((yield* rename("YVES")).code, GameCode.NicknameTaken);
      assert.strictEqual((yield* rename("a")).code, GameCode.NicknameNotAllowed);
      assert.strictEqual((yield* rename("<b>hi</b>")).code, GameCode.NicknameNotAllowed);
      assert.strictEqual((yield* rename("이달의소녀")).code, GameCode.Ok);
    }),
  );

  it.effect("refuses a wrong guest secret and a malformed guest ID the same way", () =>
    Effect.gen(function* () {
      const { guest } = yield* newPlayer("Chuu");
      assert.strictEqual(
        (yield* login({ ...guest, localPassword: "wrong" })).code,
        GameCode.UnknownCredentials,
      );
      assert.strictEqual(
        (yield* login({ ...guest, userID: "' or 1=1 --" })).code,
        GameCode.UnknownCredentials,
      );
    }),
  );

  it.effect("only accepts the token of the player's latest login", () =>
    Effect.gen(function* () {
      const olivia = yield* newPlayer("Olivia");
      const gowon = yield* newPlayer("GoWon");
      const status = "Game.getStageStatus";
      assert.strictEqual((yield* olivia.call(status)).code, GameCode.Ok);
      assert.strictEqual((yield* call(status, olivia.id, null)).code, GameCode.SessionExpired);
      assert.strictEqual(
        (yield* call(status, olivia.id, gowon.token)).code,
        GameCode.SessionExpired,
      );

      yield* login(olivia.guest);
      assert.strictEqual((yield* olivia.call(status)).code, GameCode.LoggedInElsewhere);
    }),
  );
});
