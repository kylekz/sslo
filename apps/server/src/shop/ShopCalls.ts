import type { collectibles } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { RewardItem, rewardView } from "../economy/rewardView.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  publicCall,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Shop } from "./Shop.ts";

/** Longer forms send the product to a friend. The client has those buttons switched off. */
const product = [Schema.Int, Schema.optionalKey(Schema.Never)] as const;

const artistPackView = ({ playerId, code, createdAt }: typeof collectibles.$inferSelect) => ({
  owner: playerId,
  artistPackCode: code,
  createdAt: createdAt.getTime(),
});

/**
 * Everything that costs real money. The client only opens Apple's or Google's payment screen after one of the Begin
 * calls succeeds, so refusing them all makes sure that nobody can ever be charged.
 */
const REAL_MONEY = [
  "Store.buyArtistPack",
  "Store.buyDiamond",
  "Store.buyLobbyBgItem",
  "Store.buyPopupStore",
  "Store.buyRecommendItem",
  "StarPass.buyPremiumPass",
].flatMap((name) => [`${name}Begin`, `${name}Check`]);

const notForSale = () =>
  Effect.fail(new GameError({ code: GameCode.ProductUnavailable, reason: "not for sale" }));

export const shopCalls = [
  ...REAL_MONEY.map((name) => publicCall(name, [], notForSale)),

  playerTransaction(
    "Store.buyHeadphone",
    product,
    Effect.fnUntraced(function* ([code]) {
      return reply(yield* (yield* Shop).buyHeadphones(yield* LockedPlayer, code));
    }),
  ),
  playerTransaction(
    "Store.buyRhythmPoint",
    product,
    Effect.fnUntraced(function* ([code]) {
      return reply(yield* (yield* Shop).buyRhythmPoints(yield* LockedPlayer, code));
    }),
  ),
  playerTransaction(
    "Store.buySpecialItem",
    product,
    Effect.fnUntraced(function* ([code]) {
      return reply(yield* (yield* Shop).buySpecial(yield* LockedPlayer, code));
    }),
  ),

  playerCall(
    "Store.getMyArtistPack",
    [],
    Effect.fnUntraced(function* () {
      return reply(
        (yield* (yield* Shop).artistPacks((yield* CurrentPlayer).id)).map(artistPackView),
      );
    }),
  ),
  playerTransaction(
    "Store.buyArtistPack",
    [Schema.Int],
    Effect.fnUntraced(function* ([code]) {
      const owned = yield* (yield* Shop).buyArtistPack(yield* LockedPlayer, code);
      // The client ignores a pack with any other tag until the next login
      return reply([
        rewardView("buyArtistPack", RewardItem.ArtistPack, 1, [artistPackView(owned)]),
      ]);
    }),
  ),
  playerTransaction(
    "Store.equipArtistPack",
    [Schema.Int, Schema.Boolean],
    Effect.fnUntraced(function* ([id, isEquipped]) {
      yield* (yield* Shop).equipArtistPack(yield* LockedPlayer, id, isEquipped);
      return reply();
    }),
  ),

  /** Backgrounds that are not free came with events that have ended. */
  playerCall("Store.buyLobbyBgItem", [], notForSale),
  playerCall("Account.buyProfileImage", [], notForSale),
  playerCall("Store.buyRecommendItem", [], notForSale),
  playerCall("Store.buyMyStore", [], notForSale),

  /** Nothing on sale has a limit, and no offers, tickets, memberships or point rewards exist any more. */
  playerCall("Store.getBuyCount", [], () => Effect.succeed(reply([]))),
  playerCall("Store.getConsumableItemCount", [], () => Effect.succeed(reply([]))),
  playerCall("Store.getMembership", [], () => Effect.succeed(reply([]))),
  playerCall("Store.getPurchaseEvent", [], () => Effect.succeed(reply([]))),
  playerCall("Store.getStoreCardPackPoint", [], () => Effect.succeed(reply([]))),
  playerCall("Store.isAvailablePopupStore", [], () => Effect.succeed(reply([]))),
  playerCall("Store.getMyStoreInfo", [], () =>
    Effect.fail(
      new GameError({ code: GameCode.NoDailyOffers, reason: "the daily shop is closed" }),
    ),
  ),
  /** The one shop call that does not say who is asking. */
  publicCall("Store.getLimitedBuyCount", [], () => Effect.succeed(reply())),
];
