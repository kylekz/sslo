import { packOffers } from "@sslo/content/offers";
import { Effect, Schema } from "effect";
import { LiveContent } from "../content/LiveContent.ts";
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
import { StarPasses } from "../passes/StarPasses.ts";
import { Players } from "../players/Players.ts";
import { Bundles } from "../shop/Bundles.ts";
import { Favorites } from "../songs/Favorites.ts";
import { CardBook } from "./CardBook.ts";
import { CardPacks } from "./CardPacks.ts";
import { type Card, Cards } from "./Cards.ts";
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

const showPack = Effect.fnUntraced(function* (pack: {
  readonly category: number;
  readonly size: number;
  readonly cards: ReadonlyArray<Card>;
}) {
  return reply([
    rewardView("cardPack", pack.category, pack.size, pack.cards.map((yield* Cards).view)),
  ]);
});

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
      return yield* showPack(yield* (yield* CardPacks).buy(yield* LockedPlayer, code));
    }),
  ),
  /**
   * The offers that sell limited cards, premium passes, wallpapers and profile pictures. The second number is the stock
   * the client last saw, which ours do not have.
   */
  playerTransaction(
    "Store.buyRecommendItem",
    [Schema.Int, Schema.Int, Schema.optionalKey(Schema.Never)],
    Effect.fnUntraced(function* ([code]) {
      const passes = yield* StarPasses;
      if (yield* passes.isOffer(code))
        return reply(yield* passes.buyPremium(yield* LockedPlayer, code));
      const bundles = yield* Bundles;
      if ((yield* bundles.find(code)) !== undefined)
        return reply(yield* bundles.buy(yield* LockedPlayer, code));
      const pack = yield* (yield* CardPacks).buyLimited(yield* LockedPlayer, code);
      return pack === undefined ? reply([]) : yield* showPack(pack);
    }),
  ),
  /**
   * Asked before buying an offer, in case it holds something a player can only own once. The first number is the kind of
   * shop, which is always the one with offers. The game shows the items and asks again, or just goes on.
   */
  playerCall(
    "Store.checkDuplicateItem",
    [Schema.Int, Schema.Int],
    Effect.fnUntraced(function* ([, code]) {
      const player = yield* (yield* Players).find((yield* CurrentPlayer).id);
      const items = yield* (yield* Bundles).duplicates(player, code);
      return reply({
        isAvailableToPurchase: items.length === 0,
        items: items.map((item) => ({
          objectID: item.code,
          owner: player.id,
          profileCode: item.kind === "profile_picture" ? item.code : null,
          bgCode: item.kind === "background" ? item.code : null,
          createdAt: item.createdAt.getTime(),
        })),
      });
    }),
  ),
  /** Card packs from the shop have no limit. */
  playerCall(
    "Store.getBuyCount",
    [],
    Effect.fnUntraced(function* () {
      const { content } = yield* (yield* LiveContent).current;
      const offers = packOffers(content).filter(({ perDay }) => perDay !== null);
      const { id } = yield* CurrentPlayer;
      const packs = yield* (yield* CardPacks).limitedBoughtToday(id, offers);
      const passes = yield* (yield* StarPasses).boughtOffers(id);
      const bundles = yield* (yield* Bundles).bought(id);
      const once = [...passes, ...bundles].map((code) => [code, 1] as const);
      const bought = new Map([...packs, ...once]);
      return reply(
        Array.from(bought, ([recommendStoreCode, buyCnt]) => ({
          // A missing number would count as product 0 of that shop
          cardpackStoreCode: -1,
          hpStoreCode: -1,
          diamondStoreCode: -1,
          rpStoreCode: -1,
          specialStoreCode: -1,
          recommendStoreCode,
          buyCnt,
        })),
      );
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
      yield* (yield* Favorites).replace((yield* LockedPlayer).id, "book_group", codes);
      return reply();
    }),
  ),
  playerCall(
    "CardBook.getFavoriteGroup",
    [],
    Effect.fnUntraced(function* () {
      return reply((yield* (yield* Favorites).list((yield* CurrentPlayer).id)).bookGroups);
    }),
  ),
];
