import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog, type Card } from "../catalog/Catalog.ts";
import { Database } from "../db/Database.ts";
import { rolls } from "../db/schema.ts";
import { Dice } from "../Dice.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { Cards, type NewCard } from "./Cards.ts";
import { inventoryLimit } from "./Inventory.ts";
import { guaranteedGrade, PACK_ODDS, type PackOdds } from "./odds.ts";

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const cards = yield* Cards;
  const dice = yield* Dice;

  const isOnSale = (card: Card, now: number) =>
    card.percentage > 0 && now >= (card.sellStartAt ?? 0) && now < (card.sellEndAt ?? Number.POSITIVE_INFINITY);

  /** Rolls the grade, then prism or not, then which card. */
  const draw = Effect.fnUntraced(function* (odds: PackOdds, now: number) {
    const { grade } = yield* dice.pick(odds.grades, ({ weight }) => weight);
    const isPrism = yield* dice.succeeds(odds.prismPercent);
    const candidates = [...catalog.cards.values()].filter((card) => isOnSale(card, now) && cards.isPrism(card.code) === isPrism);
    const card = yield* dice.pick(candidates, ({ percentage }) => percentage);
    return { cardCode: card.code, grade, level: 1 } satisfies NewCard;
  });

  /** Opens a pack without charging for it. If no card reaches the grade the pack promises, the last one is raised to it. */
  const open = Effect.fn("CardPacks.open")(function* (playerId: number, category: number, size: number, subject: string) {
    const odds = PACK_ODDS.get(category);
    if (odds === undefined) return yield* Effect.die(`no odds for pack category ${category}`);
    const now = (yield* DateTime.now).epochMilliseconds;
    const drawn = yield* Effect.replicateEffect(draw(odds, now), size);
    const promised = guaranteedGrade(category, size);
    const isShort = promised !== undefined && drawn.every((card) => card.grade < promised);
    const contents = drawn.map((card, index) => (isShort && index === size - 1 ? { ...card, grade: promised } : card));
    yield* db.insert(rolls).values({ playerId, subject, detail: { odds, promised, contents } }).pipe(Effect.orDie);
    return contents;
  });

  const buy = Effect.fn("CardPacks.buy")(function* (player: Player, code: number) {
    const pack = catalog.cardPacks.get(code);
    // The table also lists the free packs that were given for watching an ad
    if (pack === undefined || pack.price === 0 || !PACK_ODDS.has(pack.paymentCategory)) {
      return yield* new GameError({ code: GameCode.ProductUnavailable, reason: `pack ${code} is not on sale` });
    }
    const size = pack.quantity + pack.bonusQuantity;
    if ((yield* cards.count(player.id)) + size > inventoryLimit(player)) {
      return yield* new GameError({ code: GameCode.InventoryFull, reason: "no room for the pack" });
    }
    const currency = pack.paymentCategory === 0 ? "rhythm_point" : "diamond";
    const subject = `pack:${code}`;
    yield* wallet.charge(player, currency, pack.price, subject);
    const contents = yield* open(player.id, pack.paymentCategory, size, subject);
    return { category: pack.paymentCategory, size, cards: yield* cards.create(player.id, contents) };
  });

  return { open, buy };
});

export class CardPacks extends Context.Service<CardPacks, Effect.Success<typeof make>>()("@sslo/server/cards/CardPacks") {
  static readonly layer = Layer.effect(CardPacks, make);
}
