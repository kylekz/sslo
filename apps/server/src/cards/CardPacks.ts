import { Database } from "@sslo/database/Database";
import { rolls } from "@sslo/database/schema";
import type { Grade, NewCard, RollDetail } from "@sslo/database/types";
import { Clock, Context, Effect, Layer } from "effect";
import { type Card, Catalog } from "../catalog/Catalog.ts";
import { Dice } from "../Dice.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { Cards } from "./Cards.ts";
import { guaranteedGrade, PACK_ODDS, type PackKind, PRISM_PERCENT } from "./odds.ts";

/** The client's number for premium packs. The rest are normal ones. */
const PREMIUM = 1;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const cards = yield* Cards;
  const dice = yield* Dice;

  const isOnSale = (card: Card, now: number) =>
    card.percentage > 0 &&
    now >= (card.sellStartAt ?? 0) &&
    now < (card.sellEndAt ?? Number.POSITIVE_INFINITY);

  const drawCard = Effect.fnUntraced(function* (grade: Grade, prismPercent: number) {
    const now = yield* Clock.currentTimeMillis;
    const isPrism = yield* dice.succeeds(prismPercent);
    const candidates = [...catalog.cards.values()].filter(
      (card) => isOnSale(card, now) && cards.isPrism(card.code) === isPrism,
    );
    const { code } = yield* dice.pick(candidates, ({ percentage }) => percentage);
    return { cardCode: code, grade, level: 1 } satisfies NewCard;
  });

  const remember = (playerId: number, subject: string, detail: RollDetail) =>
    db.insert(rolls).values({ playerId, subject, detail }).pipe(Effect.orDie);

  /** Draws the cards of a pack. If none reaches the grade the pack promises, the last one is raised to it. */
  const open = Effect.fn("CardPacks.open")(function* (
    playerId: number,
    kind: PackKind,
    size: number,
    subject: string,
  ) {
    const odds = PACK_ODDS[kind];
    const drawn = yield* Effect.replicateEffect(
      Effect.flatMap(
        dice.pick(odds.grades, ({ weight }) => weight),
        ({ grade }) => drawCard(grade, odds.prismPercent),
      ),
      size,
    );
    const promised = guaranteedGrade(kind, size);
    const isShort = promised !== undefined && drawn.every((card) => card.grade < promised);
    const contents = drawn.map((card, index) =>
      isShort && index === size - 1 ? { ...card, grade: promised } : card,
    );
    yield* remember(playerId, subject, { odds, promised, contents });
    return contents;
  });

  /** Random cards of a fixed grade, which some rewards give. */
  const drawGrade = Effect.fn("CardPacks.drawGrade")(function* (
    playerId: number,
    grade: Grade,
    size: number,
    subject: string,
  ) {
    const contents = yield* Effect.replicateEffect(drawCard(grade, PRISM_PERCENT), size);
    yield* remember(playerId, subject, { prismPercent: PRISM_PERCENT, contents });
    return contents;
  });

  const buy = Effect.fn("CardPacks.buy")(function* (player: Player, code: number) {
    const pack = catalog.cardPacks.get(code);
    // The table also lists the free packs that were given for watching an ad
    if (pack === undefined || pack.price === 0) {
      return yield* new GameError({
        code: GameCode.ProductUnavailable,
        reason: `pack ${code} is not on sale`,
      });
    }
    const size = pack.quantity + pack.bonusQuantity;
    if (!(yield* cards.hasRoom(player, size))) {
      return yield* new GameError({ code: GameCode.InventoryFull, reason: "no room for the pack" });
    }
    const isPremium = pack.paymentCategory === PREMIUM;
    const subject = `pack:${code}`;
    yield* wallet.charge(player, isPremium ? "diamond" : "rhythm_point", pack.price, subject);
    const contents = yield* open(player.id, isPremium ? "premium" : "normal", size, subject);
    return {
      category: pack.paymentCategory,
      size,
      cards: yield* cards.create(player.id, contents),
    };
  });

  return { open, drawGrade, buy };
});

export class CardPacks extends Context.Service<CardPacks, Effect.Success<typeof make>>()(
  "@sslo/server/cards/CardPacks",
) {
  static readonly layer = Layer.effect(CardPacks, make);
}
