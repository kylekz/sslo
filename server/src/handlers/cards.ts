import { z } from "zod";
import { cardsOf, setEquipped } from "../cards";
import { ok, playerCall, route, type Handler, type Handlers } from "../protocol";

const singleCard = z.tuple([z.number(), z.unknown(), z.number()]);

/** The client sends lists as JSON inside a string. */
const cardList = z.string().transform((text) => z.array(z.number()).parse(JSON.parse(text)));
const severalCards = z.tuple([z.number(), z.unknown(), cardList]);

function equipOne(isEquipped: boolean): Handler {
  return route(singleCard, ([id, , card]) => {
    setEquipped(id, [card], isEquipped);
    return ok();
  });
}

function equipMany(isEquipped: boolean): Handler {
  return route(severalCards, ([id, , cards]) => {
    setEquipped(id, cards, isEquipped);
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
  "CardInventory.equip": equipOne(true),
  "CardInventory.unequip": equipOne(false),
  "CardInventory.multiEquip": equipMany(true),
  "CardInventory.multiUnequip": equipMany(false),
};
