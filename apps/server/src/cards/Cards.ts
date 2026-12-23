import { and, eq, inArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Database } from "../db/Database.ts";
import { cards } from "../db/schema.ts";
import { Dice } from "../Dice.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { CardBook } from "./CardBook.ts";
import { type Grade, statsCode } from "./grades.ts";

export type Card = typeof cards.$inferSelect;
export type NewCard = { readonly cardCode: number; readonly grade: Grade; readonly level: number };

const PRISM = 1;

const BASE_SLOTS = 200;

/** How many cards a player can own, including the ones in decks. */
export const inventoryLimit = (player: Player): number => BASE_SLOTS + player.cardSlotsBought;

/** Prism cards are 10% stronger. Whole numbers keep the rounding exact. */
const withPrismBonus = (stat: number): number => Math.floor((stat * 11) / 10);

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const book = yield* CardBook;
  const dice = yield* Dice;

  /** Decks hold one card per member and group, so cards that share a slot replace each other. */
  const slotOf = (cardCode: number): string => {
    const card = catalog.cards.get(cardCode);
    return `${card?.groupID}:${card?.artistID}`;
  };

  const isPrism = (cardCode: number): boolean => catalog.cards.get(cardCode)?.type === PRISM;

  const isPowerUp = (cardCode: number): boolean =>
    (catalog.cards.get(cardCode)?.intensifyPercentage ?? 0) > 0;

  const rollStats = Effect.fnUntraced(function* ({ cardCode, grade, level }: NewCard) {
    const range = catalog.cardStats.get(statsCode(grade, level));
    if (range === undefined) return yield* Effect.die(`no stats for grade ${grade} level ${level}`);
    const energy = yield* dice.between(range.minEnergy, range.maxEnergy);
    const score = yield* dice.between(range.minScore, range.maxScore);
    return isPrism(cardCode)
      ? { energy: withPrismBonus(energy), score: withPrismBonus(score) }
      : { energy, score };
  });

  const create = Effect.fn("Cards.create")(function* (
    playerId: number,
    added: ReadonlyArray<NewCard>,
    isEquipped = false,
  ) {
    if (added.length === 0) return [];
    const rows = yield* Effect.forEach(added, (card) =>
      Effect.map(rollStats(card), (stats) => ({ playerId, ...card, ...stats, isEquipped })),
    );
    const created = yield* db.insert(cards).values(rows).returning().pipe(Effect.orDie);
    yield* book.record(playerId, created);
    return created;
  });

  const list = Effect.fn("Cards.list")((playerId: number) =>
    db
      .select()
      .from(cards)
      .where(eq(cards.playerId, playerId))
      .orderBy(cards.id)
      .pipe(Effect.orDie),
  );

  /** Fails unless the player owns every one of the cards. */
  const find = Effect.fn("Cards.find")(function* (playerId: number, ids: ReadonlyArray<number>) {
    const wanted = [...new Set(ids)];
    const found = yield* db
      .select()
      .from(cards)
      .where(and(eq(cards.playerId, playerId), inArray(cards.id, wanted)))
      .pipe(Effect.orDie);
    if (found.length === wanted.length) return found;
    return yield* new GameError({
      code: GameCode.Generic,
      reason: "a card does not belong to the player",
    });
  });

  const update = (
    ids: ReadonlyArray<number>,
    values: Partial<Pick<Card, "isEquipped" | "isLocked">>,
  ) =>
    ids.length === 0
      ? Effect.void
      : db
          .update(cards)
          .set(values)
          .where(inArray(cards.id, [...ids]))
          .pipe(Effect.asVoid, Effect.orDie);

  /** The client only names the new cards, so the ones they replace have to be taken off here. */
  const equip = Effect.fn("Cards.equip")(function* (playerId: number, ids: ReadonlyArray<number>) {
    const added = yield* find(playerId, ids);
    const slots = new Set(added.map((card) => slotOf(card.cardCode)));
    if (slots.size !== added.length) {
      return yield* new GameError({
        code: GameCode.Generic,
        reason: "two cards for the same member",
      });
    }
    const owned = yield* list(playerId);
    const replaced = owned.filter((card) => card.isEquipped && slots.has(slotOf(card.cardCode)));
    yield* update(
      replaced.map((card) => card.id),
      { isEquipped: false },
    );
    yield* update(ids, { isEquipped: true });
  });

  const unequip = Effect.fn("Cards.unequip")(function* (
    playerId: number,
    ids: ReadonlyArray<number>,
  ) {
    yield* find(playerId, ids);
    yield* update(ids, { isEquipped: false });
  });

  const setLocked = Effect.fn("Cards.setLocked")(function* (
    playerId: number,
    ids: ReadonlyArray<number>,
    isLocked: boolean,
  ) {
    yield* find(playerId, ids);
    yield* update(ids, { isLocked });
  });

  const view = (card: Card) => ({
    objectID: card.id,
    cardID: card.cardCode,
    grade: card.grade,
    level: card.level,
    energy: card.energy,
    score: card.score,
    isEquip: card.isEquipped,
    isLock: card.isLocked,
    isPrism: isPrism(card.cardCode),
  });

  const hasRoom = Effect.fn("Cards.hasRoom")(function* (player: Player, added: number) {
    return (
      (yield* db.$count(cards, eq(cards.playerId, player.id))) + added <= inventoryLimit(player)
    );
  }, Effect.orDie);

  /** Cards the player can give up. Decks, locks and the favourite card protect the rest. */
  const findSpendable = Effect.fn("Cards.findSpendable")(function* (
    player: Player,
    ids: ReadonlyArray<number>,
  ) {
    const found = yield* find(player.id, ids);
    if (found.length !== ids.length) {
      return yield* new GameError({
        code: GameCode.Generic,
        reason: "the same card was sent twice",
      });
    }
    if (
      found.some((card) => card.isEquipped || card.isLocked || card.id === player.favoriteCardId)
    ) {
      return yield* new GameError({ code: GameCode.Generic, reason: "a card is in use" });
    }
    return found;
  });

  const remove = Effect.fn("Cards.remove")((ids: ReadonlyArray<number>) =>
    db
      .delete(cards)
      .where(inArray(cards.id, [...ids]))
      .pipe(Effect.asVoid, Effect.orDie),
  );

  /** Turns a card into another version of itself, with new stats if its strength changed. */
  const transform = Effect.fn("Cards.transform")(function* (card: Card, to: NewCard) {
    const isStronger = to.grade !== card.grade || to.level !== card.level;
    const stats = isStronger ? yield* rollStats(to) : { energy: card.energy, score: card.score };
    const [changed] = yield* db
      .update(cards)
      .set({ ...to, ...stats })
      .where(eq(cards.id, card.id))
      .returning()
      .pipe(Effect.orDie);
    if (changed === undefined) return yield* Effect.die(`card ${card.id} disappeared`);
    yield* book.record(card.playerId, [changed]);
    return changed;
  });

  /** The short form next to a player's name. */
  const leaderView = (card: Card | null) =>
    card === null ? null : { c: card.cardCode, g: card.grade, l: card.level };

  return {
    create,
    list,
    hasRoom,
    find,
    findSpendable,
    remove,
    transform,
    equip,
    unequip,
    setLocked,
    isPrism,
    isPowerUp,
    slotOf,
    view,
    leaderView,
  };
});

export class Cards extends Context.Service<Cards, Effect.Success<typeof make>>()(
  "@sslo/server/cards/Cards",
) {
  static readonly layer = Layer.effect(Cards, make);
}
