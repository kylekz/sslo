import { z } from "zod";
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

export function setEquipped(accountId: number, cardIds: number[], isEquipped: boolean): void {
  const update = db.query("UPDATE cards SET isEquipped = $isEquipped WHERE id = $id AND accountId = $accountId");
  db.transaction(() => cardIds.forEach((id) => update.run({ id, accountId, isEquipped })))();
}
