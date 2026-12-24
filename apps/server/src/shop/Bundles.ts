import type { GameCatalog } from "@sslo/content/catalog";
import { Database } from "@sslo/database/Database";
import { ledger } from "@sslo/database/schema";
import { and, eq, inArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { LiveContent } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { type Collectible, Collectibles } from "../profile/Collectibles.ts";

const reasonOf = (code: number) => `bundle:${code}`;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;
  const wallet = yield* Wallet;
  const rewards = yield* Rewards;
  const collectibles = yield* Collectibles;

  const findIn = ({ bundles }: Pick<GameCatalog, "bundles">, code: number) =>
    bundles.find((bundle) => bundle.code === code);

  /** An offer as the player's game shows it, or undefined if this is the number of something else. */
  const find = Effect.fnUntraced(function* (code: number) {
    return findIn((yield* live.atLogin).catalog, code);
  });

  /** The offers that a player has bought, which the shop shows as sold out. */
  const bought = Effect.fn("Bundles.bought")(function* (playerId: number) {
    const codes = (yield* live.atLogin).catalog.bundles.map(({ code }) => code);
    if (codes.length === 0) return [];
    const isOne = inArray(ledger.reason, codes.map(reasonOf));
    const rows = yield* db
      .selectDistinct({ reason: ledger.reason })
      .from(ledger)
      .where(and(eq(ledger.playerId, playerId), isOne));
    const reasons = new Set(rows.map(({ reason }) => reason));
    return codes.filter((code) => reasons.has(reasonOf(code)));
  }, Effect.orDie);

  /**
   * What a player has already of an offer, which the game shows before they buy it. It then compares the price with
   * their diamonds, whatever the currency is, and sends them to the diamonds if those are not enough. So it only gets an
   * answer that it can show.
   */
  const duplicates = Effect.fn("Bundles.duplicates")(function* (player: Player, code: number) {
    const bundle = yield* find(code);
    if (bundle === undefined || bundle.price.amount > player.diamonds) return [];
    const { profileSets } = (yield* live.atLogin).catalog;
    const codesOf = (kind: "background" | "profile_set") =>
      bundle.contents.flatMap((prize) => (prize.kind === kind ? [prize.code] : []));
    const wallpapers = new Set(codesOf("background"));
    const sets = codesOf("profile_set");
    const pictures = new Set(
      profileSets
        .filter((set) => sets.includes(set.code))
        .flatMap((set) => set.pictures.map((picture) => picture.code)),
    );
    const owned: ReadonlyArray<Collectible> = [
      ...(yield* collectibles.list(player.id, "background")),
      ...(yield* collectibles.list(player.id, "profile_picture")),
    ];
    return owned.filter((item) =>
      (item.kind === "background" ? wallpapers : pictures).has(item.code),
    );
  });

  const buy = Effect.fn("Bundles.buy")(function* (player: Player, code: number) {
    const { price, contents } = yield* live.findSale(`offer ${code}`, (catalog) => {
      const bundle = findIn(catalog, code);
      if (bundle === undefined) return undefined;
      const { startsAt, endsAt, price, contents } = bundle;
      return { terms: { price, contents }, startsAt, endsAt };
    });
    if ((yield* bought(player.id)).includes(code))
      return yield* new GameError({
        code: GameCode.SoldOut,
        reason: `the player has bought offer ${code}`,
      });
    const reason = reasonOf(code);
    yield* wallet.charge(player, price.currency, price.amount, reason);
    return yield* rewards.give(player, "bundle", contents, reason);
  });

  return { find, bought, duplicates, buy };
});

/** Offers with wallpapers and profile pictures, which every player can buy once. */
export class Bundles extends Context.Service<Bundles, Effect.Success<typeof make>>()(
  "@sslo/server/shop/Bundles",
) {
  static readonly layer = Layer.effect(Bundles, make);
}
