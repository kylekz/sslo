import { assert, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { GameCode } from "../src/game/GameError.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
} from "./TestApp.ts";

layer(TestApp)("Shop", (it) => {
  it.effect("never starts a purchase with real money", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      const products = ["ArtistPack", "Diamond", "LobbyBgItem", "PopupStore", "RecommendItem"].map(
        (name) => `Store.buy${name}`,
      );
      for (const name of [...products, "StarPass.buyPremiumPass"]) {
        for (const step of ["Begin", "Check"]) {
          const { code, result } = yield* player.call(`${name}${step}`, 0, "3.12.4", 1);
          assert.strictEqual(code, GameCode.ProductUnavailable, name);
          assert.isNull(result);
        }
      }
    }),
  );

  it.effect("sells headphones, rhythm points and theme changers for diamonds", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      const [headphones] = yield* resultOf(player.call("Store.buyHeadphone", 3), RewardList);
      assert.deepInclude(headphones, { item: 11, quantity: 70 });
      yield* player.call("Store.buyRhythmPoint", 0);
      yield* player.call("Store.buySpecialItem", 0);
      const {
        diamonds,
        headphones: owned,
        rhythmPoints,
        themeChangers,
      } = yield* getPlayer(player.id);
      assert.deepStrictEqual(
        { diamonds, owned, rhythmPoints, themeChangers },
        {
          diamonds: 60,
          owned: 90,
          rhythmPoints: 15_000,
          themeChangers: 1,
        },
      );

      assert.strictEqual(
        yield* codeOf(player.call("Store.buySpecialItem", 0)),
        GameCode.NotEnoughDiamonds,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Store.buySpecialItem", 1)),
        GameCode.ProductUnavailable,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyHeadphone", 99)),
        GameCode.ProductUnavailable,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyHeadphone", 3, player.id, "gift")),
        GameCode.Generic,
      );
    }),
  );

  it.effect("adds refilled headphones before new ones stop the refill", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("GoWon");
      yield* setPlayer(player.id, { headphones: 5, headphoneChargedAt: new Date(0) });
      yield* TestClock.setTime(4 * 60 * 60 * 1000);
      yield* player.call("Store.buyHeadphone", 3);
      assert.strictEqual((yield* getPlayer(player.id)).headphones, 5 + 12 + 70);
    }),
  );

  it.effect("sells each artist pack once, whichever phone it is listed for", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      assert.strictEqual(
        yield* codeOf(player.call("Store.equipArtistPack", 7, true)),
        GameCode.NotOwned,
      );
      const codes = yield* Effect.all(
        [21, 22, 21].map((code) => codeOf(player.call("Store.buyArtistPack", code))),
        {
          concurrency: "unbounded",
        },
      );
      assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 1);
      assert.strictEqual(codes.filter((code) => code === GameCode.AlreadyOwned).length, 2);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 200);
      yield* player.call("Store.equipArtistPack", 7, true);
      assert.strictEqual((yield* getPlayer(player.id)).equippedArtistPack, 7);

      const poor = yield* newPlayer("Poor");
      yield* setPlayer(poor.id, { diamonds: 99 });
      assert.strictEqual(
        yield* codeOf(poor.call("Store.buyArtistPack", 21)),
        GameCode.NotEnoughDiamonds,
      );
      assert.deepStrictEqual(
        yield* resultOf(poor.call("Store.getMyArtistPack"), Schema.Array(Schema.Unknown)),
        [],
      );
    }),
  );
});

layer(TestApp)("Profile", (it) => {
  it.effect("changes a nickname for fifty diamonds, and charges a repeated request once", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      yield* newPlayer("Taken");
      const rename = (name: string) => codeOf(player.call("Account.changeNickname", name));
      const refused = [
        ["taken", GameCode.NicknameTaken],
        ["Admin1", GameCode.NicknameNotAllowed],
        ["with space", GameCode.NicknameNotAllowed],
        ["x", GameCode.NicknameNotAllowed],
        ["ThirteenChars", GameCode.NicknameNotAllowed],
      ] as const;
      for (const [name, code] of refused) {
        assert.strictEqual(yield* codeOf(player.call("Account.isValidNickname", name)), code, name);
        assert.strictEqual(yield* rename(name), code, name);
      }
      assert.strictEqual(yield* rename("비비"), GameCode.Ok);
      assert.strictEqual(yield* rename("비비"), GameCode.Ok);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 250);
    }),
  );

  it.effect("only shows things the player owns", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("KimLip");
      const other = yield* newPlayer("Other");
      const [own] = yield* (yield* Cards).create(player.id, [
        { cardCode: 1001, grade: GRADE.S, level: 2 },
      ]);
      const [foreign] = yield* (yield* Cards).create(other.id, [
        { cardCode: 1001, grade: GRADE.S, level: 2 },
      ]);
      const change = (part: number, value: number, text: string | null) =>
        codeOf(player.call("Account.changeMyInfo", part, value, text));
      assert.strictEqual(yield* change(2, foreign?.id ?? 0, null), GameCode.Generic);
      assert.strictEqual(yield* change(2, own?.id ?? 0, null), GameCode.Ok);
      assert.strictEqual(yield* change(3, 1001, null), GameCode.Ok);
      assert.strictEqual(yield* change(4, 9999, null), GameCode.Generic);
      assert.strictEqual(yield* change(0, -2, "<script>"), GameCode.Generic);
      assert.strictEqual(yield* change(0, -2, "1a2b3c"), GameCode.Ok);
      assert.strictEqual(yield* change(5, -2, "I am admin"), GameCode.MessageNotAllowed);
      assert.strictEqual(yield* change(5, -2, "Hello"), GameCode.Ok);
      assert.strictEqual(
        yield* codeOf(player.call("Account.changeProfileImage", 1012)),
        GameCode.Generic,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Account.changeProfileImage", 1001)),
        GameCode.Ok,
      );

      const { result } = yield* other.call("Account.getMyInfo", player.id);
      assert.deepInclude(result, {
        uiColorTop: "1a2b3c",
        repCardInfo: { cardObejctID: own?.id, cardID: 1001, cardGrade: GRADE.S, cardLevel: 2 },
        stateMsg: "Hello",
      });
    }),
  );

  it.effect("shows the best card of each member in the theme a player chose", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("JinSoul");
      const other = yield* newPlayer("Visitor");
      const [best] = yield* (yield* Cards).create(player.id, [
        { cardCode: 1002, grade: GRADE.A, level: 1 },
        { cardCode: 1002, grade: GRADE.B, level: 5 },
      ]);
      yield* player.call("Account.changeMyInfo", 3, 1001, null);
      const { repThemeCardList } = yield* resultOf(
        other.call("Account.getMyInfo", player.id),
        Schema.Struct({
          repThemeCardList: Schema.Array(
            Schema.Struct({ cardObejctID: Schema.Int, cardID: Schema.Int }),
          ),
        }),
      );
      assert.strictEqual(repThemeCardList.length, 11);
      assert.deepInclude(repThemeCardList, { cardObejctID: best?.id ?? 0, cardID: 1002 });
    }),
  );

  it.effect("remembers the lobby backgrounds and the language", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Choerry");
      const change = (name: string, ...params: ReadonlyArray<unknown>) =>
        codeOf(player.call(`Account.${name}`, ...params));
      const backgrounds = Effect.map(getPlayer(player.id), (row) => row.equippedBackgrounds);
      assert.strictEqual(yield* change("changeMyLobbyBg", 1003), GameCode.Ok);
      assert.strictEqual(yield* change("changeLobbyBgList", 1004, true), GameCode.Ok);
      assert.strictEqual(yield* change("changeLobbyBgList", 1004, true), GameCode.Ok);
      assert.deepStrictEqual(yield* backgrounds, [1003, 1004]);
      assert.strictEqual(yield* change("changeLobbyBgList", 9999, true), GameCode.Generic);
      assert.strictEqual(yield* change("changeLobbyBgList", 1003, false), GameCode.Ok);
      assert.deepStrictEqual(yield* backgrounds, [1004]);

      assert.strictEqual(yield* change("changeLanguage", 2), GameCode.Ok);
      assert.strictEqual((yield* getPlayer(player.id)).language, 2);
    }),
  );
});
