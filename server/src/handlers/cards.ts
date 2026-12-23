import { z } from "zod";
import { cardsOf, equip, unequip } from "../cards";
import { ok, playerCall, route, type Handler, type Handlers } from "../protocol";

const singleCard = z.tuple([z.number(), z.unknown(), z.number()]);

/** The client sends lists as JSON inside a string. */
const cardList = z.string().transform((text) => z.array(z.number()).parse(JSON.parse(text)));
const severalCards = z.tuple([z.number(), z.unknown(), cardList]);

type Change = (accountId: number, cardIds: number[]) => void;

function one(change: Change): Handler {
  return route(singleCard, ([id, , card]) => {
    change(id, [card]);
    return ok();
  });
}

function many(change: Change): Handler {
  return route(severalCards, ([id, , cards]) => {
    change(id, cards);
    return ok();
  });
}

export const cards: Handlers = {
  "CardInventory.getCardList": route(playerCall, ([id]) =>
    ok(
      cardsOf(id).map((card) => ({
        objectID: card.id,
        cardID: card.cardCode,
        grade: card.grade,
        level: card.level,
        energy: card.energy,
        score: card.score,
        isEquip: card.isEquipped,
        isLock: card.isLocked,
        isPrism: false,
      })),
    ),
  ),
  "CardInventory.equip": one(equip),
  "CardInventory.unequip": one(unequip),
  "CardInventory.multiEquip": many(equip),
  "CardInventory.multiUnequip": many(unequip),
};
