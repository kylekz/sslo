import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { GameCode } from "../src/game/GameError.ts";
import { call, TestApp } from "./TestApp.ts";

const Guest = Schema.Struct({ userObjectID: Schema.Int, userID: Schema.String, localPassword: Schema.String });

const createGuest = Effect.fnUntraced(function* (nickname?: string) {
  const { result } = yield* call("Account.createAuthentication");
  const guest = yield* Schema.decodeUnknownEffect(Guest)(result);
  if (nickname !== undefined) {
    const { code } = yield* call("Account.createAccount", 0, guest.userID, guest.localPassword, nickname, 1, 2);
    assert.strictEqual(code, GameCode.Ok);
  }
  return guest;
});

const login = (guest: typeof Guest.Type) => call("Account.login", 0, guest.userID, guest.localPassword, 2, "3.12.4", true);

layer(TestApp)("Accounts", (it) => {
  it.effect("asks for a nickname before the first login", () =>
    Effect.gen(function* () {
      const guest = yield* createGuest();
      assert.strictEqual((yield* login(guest)).code, GameCode.PlayerNotNamed);
    }),
  );

  it.effect("refuses a nickname that is taken, in any case, or not allowed", () =>
    Effect.gen(function* () {
      yield* createGuest("Yves");
      const other = yield* createGuest();
      const rename = (nickname: string) => call("Account.createAccount", 0, other.userID, other.localPassword, nickname, 1, 2);
      assert.strictEqual((yield* rename("YVES")).code, GameCode.NicknameTaken);
      assert.strictEqual((yield* rename("a")).code, GameCode.NicknameNotAllowed);
      assert.strictEqual((yield* rename("<b>hi</b>")).code, GameCode.NicknameNotAllowed);
      assert.strictEqual((yield* rename("이달의소녀")).code, GameCode.Ok);
    }),
  );

  it.effect("refuses a wrong guest secret and a malformed guest ID the same way", () =>
    Effect.gen(function* () {
      const guest = yield* createGuest("Chuu");
      assert.strictEqual((yield* login({ ...guest, localPassword: "wrong" })).code, GameCode.UnknownCredentials);
      assert.strictEqual((yield* login({ ...guest, userID: "' or 1=1 --" })).code, GameCode.UnknownCredentials);
    }),
  );
});
