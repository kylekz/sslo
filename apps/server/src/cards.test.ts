import { expect, test } from "bun:test";
import { createGuest } from "./accounts";
import { cardsOf, equip, unequip } from "./cards";
import { db } from "./db";

function cardIds(accountId: number, isEquipped: boolean): number[] {
  return cardsOf(accountId).filter((card) => card.isEquipped === isEquipped).map((card) => card.id);
}

test("equipping a card replaces the same member's card and leaves the others", () => {
  const player = createGuest().id;
  const other = createGuest().id;
  const [heejin = 0, hyunjin = 0, ...rest] = cardIds(player, true);
  const insert = "INSERT INTO cards (accountId, cardCode, energy, score) VALUES (?, 9001, 10, 10)";
  const newHeejin = Number(db.run(insert, [player]).lastInsertRowid);

  equip(player, [newHeejin]);
  expect(cardIds(player, true)).toEqual([hyunjin, ...rest, newHeejin]);

  unequip(player, [hyunjin]);
  expect(cardIds(player, false)).toEqual([heejin, hyunjin]);

  unequip(other, [newHeejin]);
  expect(cardIds(player, true)).toContain(newHeejin);
});
