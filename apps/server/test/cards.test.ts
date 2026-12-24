import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { cards, ledger } from "@sslo/database/schema";
import type { NewCard } from "@sslo/database/types";
import { and, eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { GameCode } from "../src/game/GameError.ts";
import { HOPELESS_POWER_UP, SURE_POWER_UP, UPGRADE_PRICE } from "./CatalogTest.ts";
import {
  call,
  codeOf,
  getPlayer,
  newPlayer,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const PREMIUM_30 = 0;
const NORMAL_5 = 5;
const FREE_AD_PACK = 900;

const CardView = Schema.Struct({
  objectID: Schema.Int,
  cardID: Schema.Int,
  grade: Schema.Int,
  level: Schema.Int,
  energy: Schema.Int,
  isEquip: Schema.Boolean,
  isPrism: Schema.Boolean,
});
const PackReply = Schema.Tuple([
  Schema.Struct({ quantity: Schema.Int, context: Schema.Array(CardView) }),
]);
const UpgradeReply = Schema.Struct({ intensifyResult: Schema.Array(Schema.Int), card: CardView });

const owned = Effect.fnUntraced(function* (player: TestPlayer) {
  const { result } = yield* player.call("CardInventory.getCardList");
  return yield* Schema.decodeUnknownEffect(Schema.Array(CardView))(result);
});

const give = Effect.fnUntraced(function* (player: TestPlayer, ...added: ReadonlyArray<NewCard>) {
  return (yield* (yield* Cards).create(player.id, added)).map((card) => card.id);
});

const C1 = (cardCode: number): NewCard => ({ cardCode, grade: GRADE.C, level: 1 });

layer(TestApp)("Cards", (it) => {
  it.effect("gives new players one starter deck, even if sign-up is repeated", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      const { userID, localPassword } = player.guest;
      const again = (name: string) =>
        codeOf(call("Account.createAccount", 0, userID, localPassword, name, 1, 2));
      assert.strictEqual(yield* again("HeeJin"), GameCode.Ok);
      assert.strictEqual(yield* again("Renamed"), GameCode.Generic);

      const deck = yield* owned(player);
      assert.strictEqual(deck.length, 11);
      assert.isTrue(deck.every((card) => card.isEquip && card.grade === GRADE.C));
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 300);
    }),
  );

  it.effect("sells packs at the table price, with the grade they promise", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      const { code, result } = yield* player.call("Store.buyCardPack", PREMIUM_30);
      assert.strictEqual(code, GameCode.Ok);
      const [{ quantity, context }] = yield* Schema.decodeUnknownEffect(PackReply)(result);
      assert.strictEqual(quantity, 30);
      assert.strictEqual(context.length, 30);
      assert.isTrue(context.some((card) => card.grade === GRADE.R));
      assert.isTrue(context.every((card) => card.grade >= GRADE.B && card.cardID < 1300));
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 60);
      assert.strictEqual((yield* owned(player)).length, 41);

      assert.strictEqual(
        yield* codeOf(player.call("Store.buyCardPack", PREMIUM_30)),
        GameCode.NotEnoughDiamonds,
      );
      assert.strictEqual((yield* owned(player)).length, 41);
    }),
  );

  it.effect("refuses ad packs, gifts, unknown packs and packs that do not fit", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      const friend = yield* newPlayer("Friend");
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyCardPack", FREE_AD_PACK)),
        GameCode.ProductUnavailable,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyCardPack", 12345)),
        GameCode.ProductUnavailable,
      );
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyCardPack", NORMAL_5, friend.id, "hi")),
        GameCode.Generic,
      );

      yield* give(player, ...Array.from({ length: 185 }, () => C1(1001)));
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyCardPack", NORMAL_5)),
        GameCode.InventoryFull,
      );
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_000);

      assert.strictEqual(yield* codeOf(player.call("Store.buyInvenExpand")), GameCode.Ok);
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyInvenExpand")),
        GameCode.ProductMissing,
      );
      assert.strictEqual(yield* codeOf(player.call("Store.buyCardPack", NORMAL_5)), GameCode.Ok);
    }),
  );

  it.effect("cannot overspend by buying in parallel", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      const buys = Array.from({ length: 6 }, () =>
        codeOf(player.call("Store.buyCardPack", NORMAL_5)),
      );
      const codes = yield* Effect.all(buys, { concurrency: "unbounded" });
      assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 2);
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 0);
      assert.strictEqual((yield* owned(player)).length, 21);
    }),
  );

  it.effect("uses up every card it tried, and stops at the highest level", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      const [target = 0, sure = 0, hopeless = 0, ...cards] = yield* give(
        player,
        { ...C1(1001), level: 2 },
        C1(SURE_POWER_UP),
        C1(HOPELESS_POWER_UP),
        C1(1002),
        C1(1003),
      );
      const materials = JSON.stringify([sure, hopeless, ...cards]);
      const { result } = yield* player.call("CardInventory.intensify", target, materials, 1, 1);
      const { intensifyResult, card } = yield* Schema.decodeUnknownEffect(UpgradeReply)(result);
      assert.deepStrictEqual(intensifyResult, [0, 1, 0, 0]);
      assert.strictEqual(card.level, 5);
      // Power-up cards are free
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_000 - 2 * UPGRADE_PRICE);

      const [spare = 0, another = 0] = yield* give(player, C1(1002), C1(1003));
      const more = player.call("CardInventory.intensify", target, `[${spare},${another}]`, 1, 1);
      assert.strictEqual(yield* codeOf(more), GameCode.Generic);
      assert.isTrue((yield* owned(player)).some((left) => left.objectID === spare));
    }),
  );

  it.effect("keeps leftover materials when the top level is reached early", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Leftover");
      const [target = 0, first = 0, second = 0] = yield* give(
        player,
        { ...C1(1001), level: 4 },
        C1(1002),
        C1(1003),
      );
      const { result } = yield* player.call(
        "CardInventory.intensify",
        target,
        `[${first},${second}]`,
        1,
        1,
      );
      const { intensifyResult } = yield* Schema.decodeUnknownEffect(UpgradeReply)(result);
      assert.deepStrictEqual(intensifyResult, [0]);
      const left = (yield* owned(player)).map((card) => card.objectID);
      assert.isFalse(left.includes(first));
      assert.isTrue(left.includes(second));
    }),
  );

  it.effect("merges two matching cards into the next grade", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("KimLip");
      const max = (cardCode: number): NewCard => ({ cardCode, grade: GRADE.C, level: 5 });
      const [target = 0, match = 0, otherMember = 0, low = 0] = yield* give(
        player,
        max(1001),
        max(1201),
        max(1002),
        C1(1201),
      );
      const upgrade = (material: number) =>
        player.call("CardInventory.upgrade", target, material, 1);
      assert.strictEqual(yield* codeOf(upgrade(otherMember)), GameCode.Generic);
      assert.strictEqual(yield* codeOf(upgrade(low)), GameCode.Generic);
      assert.strictEqual(yield* codeOf(upgrade(target)), GameCode.Generic);

      const { card } = yield* Schema.decodeUnknownEffect(UpgradeReply)(
        (yield* upgrade(match)).result,
      );
      assert.deepInclude(card, {
        objectID: target,
        cardID: 1001,
        grade: GRADE.B,
        level: 1,
        energy: 15,
      });
      assert.isFalse((yield* owned(player)).some((left) => left.objectID === match));
    }),
  );

  it.effect("protects cards that are equipped, locked, favourite or someone else's", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("JinSoul");
      const other = yield* newPlayer("Other");
      const [free = 0, locked = 0, favorite = 0, equipped = 0] = yield* give(
        player,
        C1(1001),
        C1(1002),
        C1(1003),
        C1(1004),
      );
      const [foreign = 0] = yield* give(other, C1(1001));
      yield* player.call("CardInventory.lock", locked, true);
      yield* player.call("CardInventory.equip", equipped);
      yield* setPlayer(player.id, { favoriteCardId: favorite });
      const before = (yield* owned(player)).length;

      for (const id of [locked, favorite, equipped, foreign, 999_999]) {
        assert.strictEqual(
          yield* codeOf(player.call("CardInventory.sells", `[${free},${id}]`)),
          GameCode.Generic,
        );
        assert.strictEqual(
          yield* codeOf(player.call("CardInventory.intensify", free, `[${id}]`, 1, 1)),
          GameCode.Generic,
        );
      }
      assert.strictEqual(
        yield* codeOf(player.call("CardInventory.sells", `[${free},${free}]`)),
        GameCode.Generic,
      );
      assert.strictEqual((yield* owned(player)).length, before);

      assert.strictEqual(
        yield* codeOf(player.call("CardInventory.sells", `[${free}]`)),
        GameCode.Ok,
      );
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_200);
      assert.strictEqual((yield* owned(other)).length, 12);
    }),
  );

  it.effect("ignores odds and prices sent by the client", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Choerry");
      const [target = 0, material = 0] = yield* give(player, C1(1001), C1(1002));
      const cheap = player.call("CardInventory.intensify", target, `[${material}]`, 1, 100);
      const lucky = player.call("CardInventory.intensify", target, `[${material}]`, 200, 1);
      assert.strictEqual(yield* codeOf(cheap), GameCode.EventMismatch);
      assert.strictEqual(yield* codeOf(lucky), GameCode.EventMismatch);
    }),
  );

  it.effect("replaces the equipped card of the same member only", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      const [added = 0, sameMember = 0] = yield* give(player, C1(1201), C1(1101));
      assert.strictEqual(
        yield* codeOf(player.call("CardInventory.multiEquip", `[${added},${sameMember}]`)),
        GameCode.Generic,
      );
      assert.strictEqual(yield* codeOf(player.call("CardInventory.equip", added)), GameCode.Ok);
      const deck = (yield* owned(player)).filter((card) => card.isEquip).map((card) => card.cardID);
      assert.strictEqual(deck.length, 11);
      assert.isTrue(deck.includes(1201));
      assert.isFalse(deck.includes(1001));
    }),
  );

  it.effect("changes a theme for one theme changer, keeping the card's strength", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Chuu");
      const [target = 0] = yield* give(player, { cardCode: 1001, grade: GRADE.S, level: 3 });
      const change = player.call("CardInventory.changeTheme", target);
      assert.strictEqual(yield* codeOf(change), GameCode.NoThemeChanger);
      yield* setPlayer(player.id, { themeChangers: 1 });
      const { card } = yield* Schema.decodeUnknownEffect(Schema.Struct({ card: CardView }))(
        (yield* change).result,
      );
      assert.deepInclude(card, {
        objectID: target,
        cardID: 1201,
        grade: GRADE.S,
        level: 3,
        energy: 27,
      });
      assert.strictEqual((yield* getPlayer(player.id)).themeChangers, 0);
    }),
  );

  it.effect("makes prism cards 10% stronger", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("GoWon");
      const [prism] = yield* give(player, { cardCode: 1101, grade: GRADE.B, level: 1 });
      const card = (yield* owned(player)).find(({ objectID }) => objectID === prism);
      assert.deepInclude(card, { isPrism: true, energy: 16 });
    }),
  );

  it.effect("remembers cards in the book after they are sold, and pays each achievement once", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Olivia");
      const Book = Schema.Struct({
        card: Schema.Array(Schema.Unknown),
        themePointList: Schema.Array(
          Schema.Struct({ themeID: Schema.Int, themePoint: Schema.Int }),
        ),
        cardRewardCode: Schema.Int,
        themeRewardCode: Schema.Int,
      });
      const book = Effect.flatMap(player.call("CardBook.getList", player.id), ({ result }) =>
        Schema.decodeUnknownEffect(Book)(result),
      );
      const [sold = 0] = yield* give(player, C1(1201));
      yield* player.call("CardInventory.sell", sold);
      const before = yield* book;
      assert.strictEqual(before.card.length, 12);
      assert.deepStrictEqual(before.themePointList, [
        { themeID: 1001, themePoint: 3 },
        { themeID: 1002, themePoint: 0 },
      ]);

      const claim = (code: number, type: number) =>
        codeOf(player.call("CardBook.getReward", code, type));
      assert.strictEqual(yield* claim(1, 0), GameCode.Generic);
      const claims = yield* Effect.all([claim(0, 0), claim(0, 0), claim(0, 0)], {
        concurrency: "unbounded",
      });
      assert.strictEqual(claims.filter((code) => code === GameCode.Ok).length, 1);
      assert.strictEqual(yield* claim(1, 0), GameCode.AchievementLocked);
      assert.strictEqual(yield* claim(1000, 1), GameCode.Ok);

      const after = yield* getPlayer(player.id);
      assert.strictEqual(after.diamonds, 310);
      assert.strictEqual(after.rhythmPoints, 12_200);
    }),
  );

  it.effect("keeps a ledger that adds up to every balance", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Ledger");
      yield* player.call("Store.buyCardPack", PREMIUM_30);
      yield* player.call("Store.buyCardPack", NORMAL_5);
      const { db } = yield* Database;
      const entries = yield* db.select().from(ledger).where(eq(ledger.playerId, player.id));
      const total = (currency: string) =>
        entries
          .filter((entry) => entry.currency === currency)
          .reduce((sum, entry) => sum + entry.change, 0);
      const { diamonds, rhythmPoints, headphones } = yield* getPlayer(player.id);
      assert.deepStrictEqual(
        [total("diamond"), total("rhythm_point"), total("headphone")],
        [diamonds, rhythmPoints, headphones],
      );
    }),
  );

  it.effect("takes off and locks several cards at once, or none of them", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyeJoo");
      const other = yield* newPlayer("Stranger");
      const [foreign = 0] = yield* give(other, C1(1001));
      const deck = (yield* owned(player)).map((card) => card.objectID);
      const [first = 0, second = 0, third = 0] = deck;
      const change = (name: string, ids: ReadonlyArray<number>, ...rest: ReadonlyArray<unknown>) =>
        codeOf(player.call(`CardInventory.${name}`, JSON.stringify(ids), ...rest));

      assert.strictEqual(yield* codeOf(player.call("CardInventory.unequip", first)), GameCode.Ok);
      assert.strictEqual(yield* change("multiUnequip", [second, third]), GameCode.Ok);
      assert.strictEqual(yield* change("multiUnequip", [...deck, foreign]), GameCode.Generic);
      assert.strictEqual(yield* change("multiUnequip", [first, first]), GameCode.Generic);
      assert.strictEqual((yield* owned(player)).filter((card) => card.isEquip).length, 8);

      const locked = Effect.gen(function* () {
        const { db } = yield* Database;
        const rows = yield* db
          .select()
          .from(cards)
          .where(and(eq(cards.playerId, player.id), eq(cards.isLocked, true)));
        return rows.map(({ id }) => id).toSorted((a, b) => a - b);
      });
      assert.strictEqual(yield* change("multiLock", [first, second], true), GameCode.Ok);
      assert.strictEqual(yield* change("multiLock", [third, foreign], true), GameCode.Generic);
      assert.deepStrictEqual(yield* locked, [first, second]);
      assert.strictEqual(yield* change("multiLock", [first], false), GameCode.Ok);
      assert.deepStrictEqual(yield* locked, [second]);
    }),
  );

  it.effect("remembers the favourite groups of the card book", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Bookworm");
      const set = (codes: ReadonlyArray<number>) =>
        codeOf(player.call("CardBook.setFavoriteGroup", JSON.stringify(codes)));
      const groups = Effect.map(player.call("CardBook.getFavoriteGroup"), ({ result }) => result);
      assert.strictEqual(yield* set([1001, 77]), GameCode.Ok);
      assert.deepStrictEqual(yield* groups, [1001]);
      assert.strictEqual(yield* set([1, 2, 3, 4, 5, 6]), GameCode.Generic);
      assert.deepStrictEqual(yield* groups, [1001]);
      assert.strictEqual(yield* set([]), GameCode.Ok);
      assert.deepStrictEqual(yield* groups, []);
    }),
  );
});
