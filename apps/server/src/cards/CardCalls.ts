import { Effect, Schema } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { rewardView } from "../economy/rewardView.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { IntList } from "../game/params.ts";
import { Missions } from "../missions/Missions.ts";
import { Players } from "../players/Players.ts";
import { Favorites } from "../songs/Favorites.ts";
import { CardBook } from "./CardBook.ts";
import { CardPacks } from "./CardPacks.ts";
import { Cards } from "./Cards.ts";
import { Inventory, SELL_LIMIT } from "./Inventory.ts";
import { Upgrades } from "./Upgrades.ts";

const MATERIAL_LIMIT = 5;

/** Longer than any inventory, so only a modified client can reach it. */
const CARD_LIST_LIMIT = 3_000;

const FAVORITE_GROUP_LIMIT = 5;

/** The client sends the odds and price of the event it knows about. No event is running, so both are normal. */
const requireNoEvent = (...rates: ReadonlyArray<number>) =>
  rates.every((rate) => rate === 1)
    ? Effect.void
    : Effect.fail(
        new GameError({
          code: GameCode.EventMismatch,
          reason: `no event has rates ${rates.join()}`,
        }),
      );

const equip = Effect.fnUntraced(function* (ids: ReadonlyArray<number>) {
  yield* (yield* Cards).equip((yield* LockedPlayer).id, ids);
  return reply();
});

const unequip = Effect.fnUntraced(function* (ids: ReadonlyArray<number>) {
  yield* (yield* Cards).unequip((yield* LockedPlayer).id, ids);
  return reply();
});

const lock = Effect.fnUntraced(function* (ids: ReadonlyArray<number>, isLocked: boolean) {
  yield* (yield* Cards).setLocked((yield* LockedPlayer).id, ids, isLocked);
  return reply();
});

const sell = Effect.fnUntraced(function* (ids: ReadonlyArray<number>) {
  yield* (yield* Inventory).sell(yield* LockedPlayer, ids);
  return reply();
});

const SUCCESS = 0;
const FAILURE = 1;

export const cardCalls = [
  playerCall(
    "CardInventory.getCardList",
    [],
    Effect.fnUntraced(function* () {
      const cards = yield* Cards;
      const owned = yield* cards.list((yield* CurrentPlayer).id);
      return reply(owned.map(cards.view));
    }),
  ),
  playerTransaction("CardInventory.equip", [Schema.Int], ([id]) => equip([id])),
  playerTransaction("CardInventory.unequip", [Schema.Int], ([id]) => unequip([id])),
  playerTransaction("CardInventory.multiEquip", [IntList(CARD_LIST_LIMIT)], ([ids]) => equip(ids)),
  playerTransaction("CardInventory.multiUnequip", [IntList(CARD_LIST_LIMIT)], ([ids]) =>
    unequip(ids),
  ),
  playerTransaction("CardInventory.lock", [Schema.Int, Schema.Boolean], ([id, isLocked]) =>
    lock([id], isLocked),
  ),
  playerTransaction(
    "CardInventory.multiLock",
    [IntList(CARD_LIST_LIMIT), Schema.Boolean],
    ([ids, isLocked]) => lock(ids, isLocked),
  ),
  playerTransaction("CardInventory.sell", [Schema.Int], ([id]) => sell([id])),
  playerTransaction("CardInventory.sells", [IntList(SELL_LIMIT)], ([ids]) => sell(ids)),

  playerTransaction(
    "CardInventory.intensify",
    [Schema.Int, IntList(MATERIAL_LIMIT), Schema.Finite, Schema.Finite],
    Effect.fnUntraced(function* ([targetId, materialIds, chanceRate, priceRate]) {
      yield* requireNoEvent(chanceRate, priceRate);
      const player = yield* LockedPlayer;
      const { card, attempts } = yield* (yield* Upgrades).levelUp(player, targetId, materialIds);
      yield* (yield* Missions).record(player.id, {
        kind: "cards_upgraded",
        count: attempts.length,
      });
      const intensifyResult = attempts.map(({ isSuccess }) => (isSuccess ? SUCCESS : FAILURE));
      return reply({ intensifyResult, card: (yield* Cards).view(card), provide: null });
    }),
  ),
  playerTransaction(
    "CardInventory.upgrade",
    [Schema.Int, Schema.Int, Schema.Finite],
    Effect.fnUntraced(function* ([targetId, materialId, priceRate]) {
      yield* requireNoEvent(priceRate);
      const player = yield* LockedPlayer;
      const card = yield* (yield* Upgrades).gradeUp(player, targetId, materialId);
      yield* (yield* Missions).record(player.id, { kind: "cards_upgraded", count: 1 });
      return reply({ intensifyResult: [SUCCESS], card: (yield* Cards).view(card), provide: null });
    }),
  ),
  playerTransaction(
    "CardInventory.changeTheme",
    [Schema.Int],
    Effect.fnUntraced(function* ([targetId]) {
      const card = yield* (yield* Upgrades).changeTheme(yield* LockedPlayer, targetId);
      return reply({ card: (yield* Cards).view(card) });
    }),
  ),

  playerTransaction(
    "Store.buyCardPack",
    // A longer form sends the pack to a friend. The client has that button switched off
    [Schema.Int, Schema.optionalKey(Schema.Never)],
    Effect.fnUntraced(function* ([code]) {
      const player = yield* LockedPlayer;
      const { category, size, cards } = yield* (yield* CardPacks).buy(player, code);
      yield* (yield* Missions).record(player.id, { kind: "cards_bought", count: size });
      return reply([rewardView("cardPack", category, size, cards.map((yield* Cards).view))]);
    }),
  ),
  playerTransaction(
    "Store.buyInvenExpand",
    [],
    Effect.fnUntraced(function* () {
      yield* (yield* Inventory).expand(yield* LockedPlayer);
      return reply();
    }),
  ),

  /** Also used to look at another player's book. */
  playerCall(
    "CardBook.getList",
    [Schema.Int],
    Effect.fnUntraced(function* ([ownerId]) {
      const book = yield* CardBook;
      const owner = yield* (yield* Players).find(ownerId);
      const entries = yield* book.entries(owner.id);
      return reply({
        card: entries.map(({ cardCode, grade, createdAt }) => ({
          cardID: cardCode,
          grade,
          createdAt: createdAt.getTime(),
        })),
        themePointList: book.themePoints(entries),
        cardRewardCode: owner.nextCardAchievement,
        themeRewardCode: owner.nextThemeAchievement,
        totalBuff: 0,
      });
    }),
  ),
  /** The client reports cards that are new to its book. Ours is already up to date, so this only returns the points. */
  playerCall(
    "CardBook.regist",
    [],
    Effect.fnUntraced(function* () {
      const book = yield* CardBook;
      return reply(book.themePoints(yield* book.entries((yield* CurrentPlayer).id)));
    }),
  ),
  playerTransaction(
    "CardBook.getReward",
    [Schema.Int, Schema.Literals([0, 1])],
    Effect.fnUntraced(function* ([code, type]) {
      const { item, quantity } = yield* (yield* CardBook).claim(yield* LockedPlayer, code, type);
      return reply([rewardView("cardBook", item, quantity)]);
    }),
  ),
  playerTransaction(
    "CardBook.setFavoriteGroup",
    [
      Schema.fromJsonString(
        Schema.Array(Schema.Int).check(Schema.isMaxLength(FAVORITE_GROUP_LIMIT)),
      ),
    ],
    Effect.fnUntraced(function* ([codes]) {
      const { cards } = yield* Catalog;
      const groups = new Set(Array.from(cards.values(), (card) => card.groupID));
      yield* (yield* Favorites).replace(
        (yield* LockedPlayer).id,
        "book_group",
        codes.filter((code) => groups.has(code)),
      );
      return reply();
    }),
  ),
  playerCall(
    "CardBook.getFavoriteGroup",
    [],
    Effect.fnUntraced(function* () {
      const saved = yield* (yield* Favorites).list((yield* CurrentPlayer).id);
      return reply(saved.filter(({ kind }) => kind === "book_group").map(({ code }) => code));
    }),
  ),
];
