import { z } from "zod";
import { cardSlots } from "./assets";
import { db } from "./db";

/** One card of each member from the Hi High theme. */
const STARTER_CARDS = Array.from({ length: 11 }, (_, index) => 1001 + index);

/** The lowest roll for a new grade C card. */
const STARTER_STAT = 10;

const card = z.object({
  id: z.number(),
  cardCode: z.number(),
  /** 0 to 4 for C, B, A, S and R. */
  grade: z.number(),
  level: z.number(),
  energy: z.number(),
  score: z.number(),
  isEquipped: z.coerce.boolean(),
  isLocked: z.coerce.boolean(),
});

export type Card = z.infer<typeof card>;

export function giveStarterDeck(accountId: number): void {
  const insert = db.query(
    "INSERT INTO cards (accountId, cardCode, energy, score, isEquipped) VALUES ($accountId, $cardCode, $stat, $stat, 1)",
  );
  db.transaction(() => STARTER_CARDS.forEach((cardCode) => insert.run({ accountId, cardCode, stat: STARTER_STAT })))();
}

export function cardsOf(accountId: number): Card[] {
  return z.array(card).parse(db.query("SELECT * FROM cards WHERE accountId = $accountId").all({ accountId }));
}

function setEquipped(ids: number[], isEquipped: boolean): void {
  const update = db.query("UPDATE cards SET isEquipped = $isEquipped WHERE id = $id");
  db.transaction(() => ids.forEach((id) => update.run({ id, isEquipped })))();
}

/** The client only sends the new cards, so the ones they replace have to be taken off here. */
export function equip(accountId: number, ids: number[]): void {
  const owned = cardsOf(accountId);
  const added = owned.filter((card) => ids.includes(card.id));
  const slots = new Set(added.map((card) => cardSlots[card.cardCode]));
  const replaced = owned.filter((card) => card.isEquipped && slots.has(cardSlots[card.cardCode]));
  setEquipped(replaced.map((card) => card.id), false);
  setEquipped(added.map((card) => card.id), true);
}

export function unequip(accountId: number, ids: number[]): void {
  const removed = cardsOf(accountId).filter((card) => ids.includes(card.id));
  setEquipped(removed.map((card) => card.id), false);
}
