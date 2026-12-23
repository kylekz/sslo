import type { NewCard } from "../cards/Cards.ts";
import { GRADE, type Grade } from "../cards/grades.ts";
import type { PackKind } from "../cards/odds.ts";
import type { Currency } from "./Wallet.ts";

/** Something the game promises, before any cards in it are drawn. */
export type Prize =
  | { readonly kind: "currency"; readonly currency: Currency; readonly quantity: number }
  | { readonly kind: "theme_changer"; readonly quantity: number }
  | { readonly kind: "single_cards"; readonly grade: Grade; readonly quantity: number }
  | { readonly kind: "pack"; readonly pack: PackKind; readonly quantity: number };

/** Exactly what a player receives. */
export type Gift =
  | { readonly kind: "currency"; readonly currency: Currency; readonly quantity: number }
  | { readonly kind: "theme_changer"; readonly quantity: number }
  | { readonly kind: "cards"; readonly item: number; readonly cards: ReadonlyArray<NewCard> };

const currency =
  (name: Currency) =>
  (quantity: number): Prize => ({ kind: "currency", currency: name, quantity });
const singleCards =
  (grade: Grade) =>
  (quantity: number): Prize => ({ kind: "single_cards", grade, quantity });
const pack =
  (kind: PackKind) =>
  (quantity: number): Prize => ({ kind: "pack", pack: kind, quantity });

type Prizes = ReadonlyMap<number, (quantity: number) => Prize>;

/** The attendance tables only name a picture for each reward. These are the pictures and what they show. */
const BY_ICON: Prizes = new Map([
  [201, currency("rhythm_point")],
  [202, currency("diamond")],
  [205, singleCards(GRADE.A)],
  [206, singleCards(GRADE.S)],
  [209, pack("normal")],
  [213, pack("premium")],
  [214, pack("premium")],
  [217, pack("prism")],
  [1501, currency("rhythm_point")],
  [1508, singleCards(GRADE.B)],
  [1509, singleCards(GRADE.C)],
]);

/** The mission and league tables have their own numbers, which differ from the ones in a reply. */
const BY_ITEM: Prizes = new Map([
  [2, currency("diamond")],
  [4, currency("rhythm_point")],
  [6, currency("headphone")],
  [11, singleCards(GRADE.B)],
  [12, singleCards(GRADE.A)],
  [13, singleCards(GRADE.S)],
]);

const lookUp =
  (prizes: Prizes) =>
  (code: number, quantity: number): Prize => {
    const prize = prizes.get(code);
    if (prize === undefined) throw new Error(`no prize is known for ${code}`);
    return prize(quantity);
  };

export const prizeByIcon = lookUp(BY_ICON);
export const prizeByItem = lookUp(BY_ITEM);
