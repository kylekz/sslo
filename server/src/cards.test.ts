import { expect, mock, test } from "bun:test";

// The real table is generated from game files that are not in the repository
mock.module("./assets", () => ({ cardSlots: { 1001: "1001-heejin", 1002: "1001-hyunjin", 9001: "1001-heejin" } }));

const { cardsOf, equip, unequip } = await import("./cards");
const { db } = await import("./db");

function addCard(cardCode: number, isEquipped: boolean): number {
  const insert = "INSERT INTO cards (accountId, cardCode, energy, score, isEquipped) VALUES (1, ?, 10, 10, ?)";
  return Number(db.run(insert, [cardCode, isEquipped]).lastInsertRowid);
}

function equipped(): number[] {
  return cardsOf(1).filter((card) => card.isEquipped).map((card) => card.id);
}

test("equipping a card replaces the same member's card and leaves the others", () => {
  db.run("INSERT INTO accounts (id, userId, secret, createdAt) VALUES (1, 'guest', 'secret', 0)");
  const heejin = addCard(1001, true);
  const hyunjin = addCard(1002, true);
  const newHeejin = addCard(9001, false);

  equip(1, [newHeejin]);
  expect(equipped()).toEqual([hyunjin, newHeejin]);

  unequip(1, [hyunjin]);
  expect(equipped()).toEqual([newHeejin]);

  equip(2, [heejin]);
  expect(equipped()).toEqual([newHeejin]);
});
