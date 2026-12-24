import { Database } from "@sslo/database/Database";
import { cards } from "@sslo/database/schema";
import type { NewCard } from "@sslo/database/types";
import { and, eq, inArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Dice } from "../Dice.ts";
import { refuse } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { CardBook } from "./CardBook.ts";
import { statsCode } from "./grades.ts";

export type Card = typeof cards.$inferSelect;

const PRISM = 1;

const BASE_SLOTS = 200;

/** How many cards a player can own, including the ones in decks. */
export const inventoryLimit = (player: Player): number => BASE_SLOTS + player.cardSlotsBought;

/** The short form of a leader card, next to a player's name. */
export const leaderView = (card: Card | null) =>
  card && { c: card.cardCode, g: card.grade, l: card.level };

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

  /** The cards in all of the player's decks. */
  const equipped = Effect.fn("Cards.equipped")((playerId: number) =>
    db
      .select()
      .from(cards)
      .where(and(eq(cards.playerId, playerId), eq(cards.isEquipped, true)))
      .orderBy(cards.id)
      .pipe(Effect.orDie),
  );

  /** Fails unless these are different cards that the player owns. */
  const find = Effect.fn("Cards.find")(function* (playerId: number, ids: ReadonlyArray<number>) {
    const found = yield* db
      .select()
      .from(cards)
      .where(and(eq(cards.playerId, playerId), inArray(cards.id, ids)))
      .pipe(Effect.orDie);
    if (found.length === ids.length) return found;
    return yield* refuse("a card does not belong to the player");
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
          .where(inArray(cards.id, ids))
          .pipe(Effect.asVoid, Effect.orDie);

  /** The client only names the new cards, so the ones they replace have to be taken off here. */
  const equip = Effect.fn("Cards.equip")(function* (playerId: number, ids: ReadonlyArray<number>) {
    const added = yield* find(playerId, ids);
    const slots = new Set(added.map((card) => slotOf(card.cardCode)));
    if (slots.size !== added.length) return yield* refuse("two cards for the same member");
    const replaced = (yield* equipped(playerId)).filter((card) => slots.has(slotOf(card.cardCode)));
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
    return found.some(
      (card) => card.isEquipped || card.isLocked || card.id === player.favoriteCardId,
    )
      ? yield* refuse("a card is in use")
      : found;
  });

  const remove = Effect.fn("Cards.remove")((ids: ReadonlyArray<number>) =>
    db.delete(cards).where(inArray(cards.id, ids)).pipe(Effect.asVoid, Effect.orDie),
  );

  /** Turns a card into another version of itself, with new stats if its strength changed. */
  const transform = Effect.fn("Cards.transform")(function* (card: Card, changes: Partial<NewCard>) {
    const to = { ...card, ...changes };
    const isStronger = to.grade !== card.grade || to.level !== card.level;
    const stats = isStronger ? yield* rollStats(to) : {};
    const [changed] = yield* db
      .update(cards)
      .set({ ...changes, ...stats })
      .where(eq(cards.id, card.id))
      .returning()
      .pipe(Effect.orDie);
    if (changed === undefined) return yield* Effect.die(`card ${card.id} disappeared`);
    yield* book.record(card.playerId, [changed]);
    return changed;
  });

  return {
    create,
    list,
    equipped,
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
  };
});

export class Cards extends Context.Service<Cards, Effect.Success<typeof make>>()(
  "@sslo/server/cards/Cards",
) {
  static readonly layer = Layer.effect(Cards, make);
}
