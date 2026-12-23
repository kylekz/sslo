import { Database } from "@sslo/database/Database";
import { collectibles, players } from "@sslo/database/schema";
import { and, eq } from "drizzle-orm";
import { Clock, Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import type { Prize } from "../economy/gifts.ts";
import { Rewards } from "../economy/Rewards.ts";
import { RewardItem } from "../economy/rewardView.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";

type Product = { readonly price: number; readonly prize: Prize };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const rewards = yield* Rewards;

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
    const reason = `${tag}:${code}`;
    yield* wallet.charge(player, "diamond", product.price, reason);
    return yield* rewards.give(player, tag, [product.prize], reason);
  });

  const buyHeadphones = Effect.fn("Shop.buyHeadphones")((player: Player, code: number) => {
    const row = catalog.headphoneProducts.get(code);
    return buy(
      player,
      "buyHeadphone",
      code,
      row && {
        price: row.price,
        prize: {
          kind: "currency",
          currency: "headphone",
          quantity: row.quantity + row.bonusQuantity,
        },
      },
    );
  });

  const buyRhythmPoints = Effect.fn("Shop.buyRhythmPoints")((player: Player, code: number) => {
    const row = catalog.rhythmPointProducts.get(code);
    return buy(
      player,
      "buyRhythmPoint",
      code,
      row && {
        price: row.price,
        prize: {
          kind: "currency",
          currency: "rhythm_point",
          quantity: row.quantity + row.bonusQuantity,
        },
      },
    );
  });

  /** Only the theme changer is on sale. The table keeps the others from being shown by starting them in the future. */
  const buySpecial = Effect.fn("Shop.buySpecial")(function* (player: Player, code: number) {
    const row = catalog.specialProducts.get(code);
    const isOnSale =
      row?.itemCategory === RewardItem.ThemeChanger &&
      (row.sellStartAt ?? 0) <= (yield* Clock.currentTimeMillis);
    return yield* buy(
      player,
      "buySpecialItem",
      code,
      isOnSale
        ? {
            price: row.price1,
            prize: { kind: "theme_changer", quantity: row.quantity + row.bonusQuantity },
          }
        : undefined,
    );
  });

  const artistPacks = Effect.fn("Shop.artistPacks")((playerId: number) =>
    db
      .select()
      .from(collectibles)
      .where(and(eq(collectibles.playerId, playerId), eq(collectibles.kind, "artist_pack")))
      .pipe(Effect.orDie),
  );

  const buyArtistPack = Effect.fn("Shop.buyArtistPack")(function* (player: Player, code: number) {
    const pack = catalog.artistPacks.get(code);
    if (pack === undefined) {
      return yield* new GameError({
        code: GameCode.ProductUnavailable,
        reason: `artist pack ${code} does not exist`,
      });
    }
    const [owned] = yield* db
      .insert(collectibles)
      .values({ playerId: player.id, kind: "artist_pack", code: pack.artistPackID })
      .onConflictDoNothing()
      .returning()
      .pipe(Effect.orDie);
    if (owned === undefined) {
      return yield* new GameError({
        code: GameCode.AlreadyOwned,
        reason: `artist pack ${code} is already owned`,
      });
    }
    yield* wallet.charge(player, "diamond", pack.price, `buyArtistPack:${code}`);
    return owned;
  });

  const equipArtistPack = Effect.fn("Shop.equipArtistPack")(function* (
    player: Player,
    id: number,
    isEquipped: boolean,
  ) {
    if (!(yield* artistPacks(player.id)).some((pack) => pack.code === id)) {
      return yield* new GameError({
        code: GameCode.NotOwned,
        reason: `artist pack ${id} is not owned`,
      });
    }
    yield* db
      .update(players)
      .set({ equippedArtistPack: isEquipped ? id : null })
      .where(eq(players.id, player.id))
      .pipe(Effect.orDie);
  });

  return {
    buyHeadphones,
    buyRhythmPoints,
    buySpecial,
    artistPacks,
    buyArtistPack,
    equipArtistPack,
  };
});

export class Shop extends Context.Service<Shop, Effect.Success<typeof make>>()(
  "@sslo/server/shop/Shop",
) {
  static readonly layer = Layer.effect(Shop, make);
}
