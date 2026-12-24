import type { ProductKey } from "@sslo/content/GameContent";
import type { Prize } from "@sslo/content/prizes";
import { storeCodesOf } from "@sslo/content/storeItems";
import type { Currency } from "@sslo/database/types";
import { Context, Effect, Layer } from "effect";
import { Catalog, type CurrencyProduct } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { RewardItem } from "../economy/rewardView.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { type Player, Players } from "../players/Players.ts";
import { Collectibles } from "../profile/Collectibles.ts";

type Product = {
  readonly kind: Exclude<ProductKey["kind"], "card_pack">;
  readonly price: number;
  readonly prize: Prize;
};

const currencyProduct = (
  kind: Product["kind"],
  currency: Currency,
  row: CurrencyProduct | undefined,
): Product | undefined =>
  row && {
    kind,
    price: row.price,
    prize: { kind: "currency", currency, quantity: row.quantity + row.bonusQuantity },
  };

const make = Effect.gen(function* () {
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const rewards = yield* Rewards;
  const live = yield* LiveContent;
  const accounts = yield* Players;
  const collectibles = yield* Collectibles;

  /** The client takes the table price from its own copy of the balance, so we have to charge exactly that. */
  const buy = Effect.fnUntraced(function* (
    player: Player,
    tag: string,
    code: number,
    product: Product | undefined,
  ) {
    if (product === undefined) {
      return yield* new GameError({
        code: GameCode.ProductUnavailable,
        reason: `${tag} ${code} is not on sale`,
      });
    }
    const { kind, prize } = product;
    const price = yield* live.priceOf({ kind, code }, product.price);
    const reason = `${tag}:${code}`;
    yield* wallet.charge(player, "diamond", price, reason);
    return yield* rewards.give(player, tag, [prize], reason);
  });

  const buyHeadphones = Effect.fn("Shop.buyHeadphones")((player: Player, code: number) => {
    const row = catalog.headphoneProducts.get(code);
    return buy(player, "buyHeadphone", code, currencyProduct("headphones", "headphone", row));
  });

  const buyRhythmPoints = Effect.fn("Shop.buyRhythmPoints")((player: Player, code: number) => {
    const row = catalog.rhythmPointProducts.get(code);
    return buy(
      player,
      "buyRhythmPoint",
      code,
      currencyProduct("rhythm_points", "rhythm_point", row),
    );
  });

  /** We can only deliver theme changers. The table keeps the others from being shown. */
  const buySpecial = Effect.fn("Shop.buySpecial")((player: Player, code: number) => {
    const row = catalog.specialProducts.get(code);
    return buy(
      player,
      "buySpecialItem",
      code,
      row?.itemCategory === RewardItem.ThemeChanger
        ? {
            kind: "special",
            price: row.price1,
            prize: { kind: "theme_changer", quantity: row.quantity + row.bonusQuantity },
          }
        : undefined,
    );
  });

  const artistPacks = (playerId: number) => collectibles.list(playerId, "artist_pack");

  const buyArtistPack = Effect.fn("Shop.buyArtistPack")(function* (player: Player, code: number) {
    const { pack, price } = yield* live.findSale(`artist pack ${code}`, ({ artistPacks }) => {
      const found = artistPacks.find((candidate) =>
        storeCodesOf(candidate).some((store) => store.code === code),
      );
      return found?.isOnSale
        ? { terms: { pack: found.code, price: found.price }, startsAt: null, endsAt: null }
        : undefined;
    });
    const [owned] = yield* collectibles.add(player.id, "artist_pack", [pack]);
    if (owned === undefined) {
      return yield* new GameError({
        code: GameCode.AlreadyOwned,
        reason: `artist pack ${code} is already owned`,
      });
    }
    yield* wallet.charge(player, "diamond", price, `buyArtistPack:${code}`);
    return owned;
  });

  /**
   * Sells a wallpaper. The game repeats the call if the first reply got lost, and takes the price from its own balance
   * once a reply arrives. So the second one also has to succeed, without another charge.
   */
  const buyWallpaper = Effect.fn("Shop.buyWallpaper")(function* (player: Player, code: number) {
    if (yield* collectibles.owns(player.id, "background", code)) return;
    const { price } = yield* live.findSale(`wallpaper ${code}`, ({ wallpapers }) => {
      const access = wallpapers.find((wallpaper) => wallpaper.code === code)?.access;
      return access?.kind === "sale"
        ? { terms: { price: access.price }, startsAt: access.startsAt, endsAt: access.endsAt }
        : undefined;
    });
    yield* wallet.charge(player, price.currency, price.amount, `wallpaper:${code}`);
    yield* collectibles.add(player.id, "background", [code]);
  });

  const equipArtistPack = Effect.fn("Shop.equipArtistPack")(function* (
    player: Player,
    id: number,
    isEquipped: boolean,
  ) {
    if (!(yield* collectibles.owns(player.id, "artist_pack", id))) {
      return yield* new GameError({
        code: GameCode.NotOwned,
        reason: `artist pack ${id} is not owned`,
      });
    }
    yield* accounts.update(player.id, { equippedArtistPack: isEquipped ? id : null });
  });

  return {
    buyHeadphones,
    buyRhythmPoints,
    buySpecial,
    artistPacks,
    buyArtistPack,
    equipArtistPack,
    buyWallpaper,
  };
});

export class Shop extends Context.Service<Shop, Effect.Success<typeof make>>()(
  "@sslo/server/shop/Shop",
) {
  static readonly layer = Layer.effect(Shop, make);
}
