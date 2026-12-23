import type { PackOffer } from "@sslo/content/offers";
import { Database } from "@sslo/database/Database";
import { ledger, rolls } from "@sslo/database/schema";
import type { Grade, NewCard, RollDetail } from "@sslo/database/types";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { type Card, Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Dice } from "../Dice.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";
import { Cards } from "./Cards.ts";
import {
  guaranteedGrade,
  limitedPrismPercent,
  PACK_ODDS,
  type PackKind,
  PRISM_PERCENT,
} from "./odds.ts";

/** The client's number for premium packs. The rest are normal ones. */
const PREMIUM = 1;

const limitedSubject = (code: number) => `limited:${code}`;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;
  const cards = yield* Cards;
  const dice = yield* Dice;
  const live = yield* LiveContent;

  /** The cards a player can draw, which are the ones their game knows. */
  const drawable = Effect.map(live.knownCards, (known) =>
    [...catalog.cards.values()].filter(({ code }) => known.has(code)),
  );

  /** Draws from the cards every pack can have, or from the ones of some limited themes. */
  const drawCard = Effect.fnUntraced(function* (
    all: ReadonlyArray<Card>,
    grade: Grade,
    prismPercent: number,
    themes: ReadonlyArray<number> = [],
  ) {
    const isPrism = yield* dice.succeeds(prismPercent);
    const candidates = all.filter(
      (card) =>
        cards.isPrism(card.code) === isPrism &&
        (themes.length > 0 ? themes.includes(card.theme) : card.percentage > 0),
    );
    const { code } = yield* dice.pick(candidates, ({ percentage }) =>
      themes.length > 0 ? 1 : percentage,
    );
    return { cardCode: code, grade, level: 1 } satisfies NewCard;
  });

  const remember = (playerId: number, subject: string, detail: RollDetail) =>
    db.insert(rolls).values({ playerId, subject, detail }).pipe(Effect.orDie);

  /** If no card reaches the grade the pack promises, the last one is raised to it. */
  const keepPromise = (drawn: ReadonlyArray<NewCard>, promised: Grade | undefined) =>
    promised !== undefined && drawn.every((card) => card.grade < promised)
      ? drawn.map((card, index) =>
          index === drawn.length - 1 ? { ...card, grade: promised } : card,
        )
      : drawn;

  const open = Effect.fn("CardPacks.open")(function* (
    playerId: number,
    kind: PackKind,
    size: number,
    subject: string,
  ) {
    const odds = PACK_ODDS[kind];
    const all = yield* drawable;
    const drawn = yield* Effect.replicateEffect(
      Effect.flatMap(
        dice.pick(odds.grades, ({ weight }) => weight),
        ({ grade }) => drawCard(all, grade, odds.prismPercent),
      ),
      size,
    );
    const promised = guaranteedGrade(kind, size);
    const contents = keepPromise(drawn, promised);
    yield* remember(playerId, subject, { odds, promised, contents });
    return contents;
  });

  /** A premium pack that also has cards of limited themes. A pack of ten always has at least one of them. */
  const openLimited = Effect.fn("CardPacks.openLimited")(function* (
    playerId: number,
    themes: ReadonlyArray<number>,
    percent: number,
    size: number,
    subject: string,
  ) {
    const odds = { ...PACK_ODDS.premium, prismPercent: limitedPrismPercent(size) };
    const all = yield* drawable;
    const isLimited = yield* Effect.replicateEffect(dice.succeeds(percent), size);
    const isShort = size >= 10 && !isLimited.includes(true);
    const drawn = yield* Effect.forEach(isLimited, (isLucky, index) =>
      Effect.flatMap(
        dice.pick(odds.grades, ({ weight }) => weight),
        ({ grade }) =>
          drawCard(
            all,
            grade,
            odds.prismPercent,
            isLucky || (isShort && index === 0) ? themes : [],
          ),
      ),
    );
    const promised = guaranteedGrade("premium", size);
    const contents = keepPromise(drawn, promised);
    yield* remember(playerId, subject, { odds, limited: { themes, percent }, promised, contents });
    return contents;
  });

  /** Random cards of a fixed grade, which some rewards give. */
  const drawGrade = Effect.fn("CardPacks.drawGrade")(function* (
    playerId: number,
    grade: Grade,
    size: number,
    subject: string,
  ) {
    const all = yield* drawable;
    const contents = yield* Effect.replicateEffect(drawCard(all, grade, PRISM_PERCENT), size);
    yield* remember(playerId, subject, { prismPercent: PRISM_PERCENT, contents });
    return contents;
  });

  const requireRoom = Effect.fnUntraced(function* (player: Player, size: number) {
    if (!(yield* cards.hasRoom(player, size))) {
      return yield* new GameError({ code: GameCode.InventoryFull, reason: "no room for the pack" });
    }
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
    const price = yield* live.priceOf(
      { kind: "card_pack", code },
      { price: pack.price, isOnSale: true },
    );
    const size = pack.quantity + pack.bonusQuantity;
    yield* requireRoom(player, size);
    const isPremium = pack.paymentCategory === PREMIUM;
    const subject = `pack:${code}`;
    yield* wallet.charge(player, isPremium ? "diamond" : "rhythm_point", price, subject);
    const contents = yield* open(player.id, isPremium ? "premium" : "normal", size, subject);
    return {
      category: pack.paymentCategory,
      size,
      cards: yield* cards.create(player.id, contents),
    };
  });

  /** How many of each limited pack a player bought today, by the offer's code. */
  const limitedBoughtToday = Effect.fn("CardPacks.limitedBoughtToday")(function* (
    playerId: number,
    offers: ReadonlyArray<PackOffer>,
  ) {
    if (offers.length === 0) return new Map<number, number>();
    const rows = yield* db
      .select({ reason: ledger.reason, bought: count() })
      .from(ledger)
      .where(
        and(
          eq(ledger.playerId, playerId),
          gte(ledger.createdAt, KoreanTime.startOfDay(yield* KoreanTime.now)),
          inArray(
            ledger.reason,
            offers.map(({ code }) => limitedSubject(code)),
          ),
        ),
      )
      .groupBy(ledger.reason);
    const bySubject = new Map(rows.map(({ reason, bought }) => [reason, bought]));
    return new Map(offers.map(({ code }) => [code, bySubject.get(limitedSubject(code)) ?? 0]));
  }, Effect.orDie);

  const buyLimited = Effect.fn("CardPacks.buyLimited")(function* (player: Player, code: number) {
    const offer = yield* live.findOffer(code);
    const { size, price, perDay } = offer;
    const bought = (yield* limitedBoughtToday(player.id, [offer])).get(code) ?? 0;
    if (perDay !== null && bought >= perDay) {
      return yield* new GameError({
        code: GameCode.SoldOut,
        reason: `limited pack ${code} was bought ${bought} times today`,
      });
    }
    yield* requireRoom(player, size);
    const subject = limitedSubject(code);
    yield* wallet.charge(player, "diamond", price, subject);
    const { content, catalog: published } = yield* live.current;
    const release = published.releases.find(({ id }) => id === offer.theme.release);
    const contents = yield* openLimited(
      player.id,
      (release?.themes ?? []).map((theme) => theme.code),
      content.featuredPacks.themePercent,
      size,
      subject,
    );
    return { category: PREMIUM, size, cards: yield* cards.create(player.id, contents) };
  });

  return { open, drawGrade, buy, buyLimited, limitedBoughtToday };
});

export class CardPacks extends Context.Service<CardPacks, Effect.Success<typeof make>>()(
  "@sslo/server/cards/CardPacks",
) {
  static readonly layer = Layer.effect(CardPacks, make);
}
