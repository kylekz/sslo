import type { PackOffer } from "@sslo/content/offers";
import type { BoxOption, CardPool, PackKind, SingleCards } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { ledger, rolls } from "@sslo/database/schema";
import type { Grade, NewCard, PackOdds, RollDetail } from "@sslo/database/types";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { type Card, Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Dice } from "../Dice.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { Mailbox } from "../mail/Mailbox.ts";
import { did } from "../missions/deeds.ts";
import type { Player } from "../players/Players.ts";
import { Cards } from "./Cards.ts";
import { guaranteedGrade, limitedPrismPercent, PACK_ODDS, PRISM_PERCENT } from "./odds.ts";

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
  const mailbox = yield* Mailbox;

  /** Regular cards have a weight in the game's tables. Limited ones do not, and are all equally likely. */
  const drawCard = Effect.fnUntraced(function* (
    pool: ReadonlyArray<Card>,
    grade: Grade,
    prismPercent: number,
  ) {
    const isPrism = yield* dice.succeeds(prismPercent);
    const { code } = yield* dice.pick(
      pool.filter((card) => cards.isPrism(card.code) === isPrism),
      ({ percentage }) => percentage || 1,
    );
    return { cardCode: code, grade, level: 1 } satisfies NewCard;
  });

  /** The same, with a random grade. */
  const drawAtOdds = (pool: ReadonlyArray<Card>, { grades, prismPercent }: PackOdds) =>
    Effect.flatMap(
      dice.pick(grades, ({ weight }) => weight),
      ({ grade }) => drawCard(pool, grade, prismPercent),
    );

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
    pool: CardPool = { kind: "regular" },
  ) {
    const odds = PACK_ODDS[kind];
    const drawn = yield* Effect.replicateEffect(drawAtOdds(yield* live.cardsIn(pool), odds), size);
    const promised = guaranteedGrade(kind, size);
    const contents = keepPromise(drawn, promised);
    yield* remember(playerId, subject, { odds, pool, promised, contents });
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
    const limited = (yield* live.knownCards).filter(({ theme }) => themes.includes(theme));
    const regular = yield* live.cardsIn({ kind: "regular" });
    const isLimited = yield* Effect.replicateEffect(dice.succeeds(percent), size);
    const isShort = size >= 10 && !isLimited.includes(true);
    const drawn = yield* Effect.forEach(isLimited, (isLucky, index) =>
      drawAtOdds(isLucky || (isShort && index === 0) ? limited : regular, odds),
    );
    const promised = guaranteedGrade("premium", size);
    const contents = keepPromise(drawn, promised);
    yield* remember(playerId, subject, { odds, limited: { themes, percent }, promised, contents });
    return contents;
  });

  /** Random cards of a fixed grade, which some rewards give. */
  const drawSingles = Effect.fn("CardPacks.drawSingles")(function* (
    playerId: number,
    { pool, grade, isPrism, quantity }: SingleCards,
    subject: string,
  ) {
    const prismPercent = isPrism ? 100 : PRISM_PERCENT;
    const contents = yield* Effect.replicateEffect(
      drawCard(yield* live.cardsIn(pool), grade, prismPercent),
      quantity,
    );
    yield* remember(playerId, subject, { prismPercent, pool, contents });
    return contents;
  });

  /** Finds out what is in a box. */
  const openBox = Effect.fn("CardPacks.openBox")(function* (
    playerId: number,
    options: ReadonlyArray<BoxOption>,
    subject: string,
  ) {
    const { prize } = yield* dice.pick(options, ({ weight }) => weight);
    yield* remember(playerId, subject, { options, prize });
    return prize;
  });

  /** Adds the cards of a pack that was bought. */
  const handOver = Effect.fnUntraced(function* (
    playerId: number,
    contents: ReadonlyArray<NewCard>,
  ) {
    const created = yield* cards.create(playerId, contents);
    yield* did({ kind: "cards_bought", count: created.length });
    yield* did({ kind: "cards_received", cards: created, isUpgrade: false });
    return created;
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
    const price = yield* live.priceOf({ kind: "card_pack", code }, pack.price);
    const size = pack.quantity + pack.bonusQuantity;
    if (!(yield* cards.hasRoom(player, size)))
      return yield* new GameError({ code: GameCode.InventoryFull, reason: "no room for the pack" });
    const isPremium = pack.paymentCategory === PREMIUM;
    const subject = `pack:${code}`;
    yield* wallet.charge(player, isPremium ? "diamond" : "rhythm_point", price, subject);
    const contents = yield* open(player.id, isPremium ? "premium" : "normal", size, subject);
    return {
      category: pack.paymentCategory,
      size,
      cards: yield* handOver(player.id, contents),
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

  /**
   * The game does not check for room before it buys one of these, and blames the network if the server refuses. So a pack
   * that does not fit waits in the mailbox instead, and there is nothing to show.
   */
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
    if (!(yield* cards.hasRoom(player, size))) {
      yield* mailbox.sendOverflow(player.id, { kind: "cards", item: PREMIUM, cards: contents });
      yield* did({ kind: "cards_bought", count: size });
      return undefined;
    }
    return { category: PREMIUM, size, cards: yield* handOver(player.id, contents) };
  });

  return { open, drawSingles, openBox, buy, buyLimited, limitedBoughtToday };
});

export class CardPacks extends Context.Service<CardPacks, Effect.Success<typeof make>>()(
  "@sslo/server/cards/CardPacks",
) {
  static readonly layer = Layer.effect(CardPacks, make);
}
