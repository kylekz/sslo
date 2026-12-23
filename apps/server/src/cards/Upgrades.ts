import { Database } from "@sslo/database/Database";
import { players, rolls } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { LiveContent } from "../content/LiveContent.ts";
import { Dice } from "../Dice.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";
import { type Card, Cards } from "./Cards.ts";
import { GRADE, maxLevel, nextGrade, statsCode, upgradeColumn } from "./grades.ts";

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const live = yield* LiveContent;
  const wallet = yield* Wallet;
  const cards = yield* Cards;
  const dice = yield* Dice;

  const refuse = (reason: string) => new GameError({ code: GameCode.Generic, reason });

  const findTarget = Effect.fnUntraced(function* (player: Player, id: number) {
    const [target] = yield* cards.find(player.id, [id]);
    if (target === undefined || cards.isPowerUp(target.cardCode))
      return yield* refuse("this card cannot be upgraded");
    return target;
  });

  /** The chance in percent and the price in rhythm points of using up one card on another. */
  const oddsOf = Effect.fnUntraced(function* (target: Card, material: Card) {
    const powerUp = catalog.cards.get(material.cardCode)?.intensifyPercentage ?? 0;
    if (powerUp > 0) return { chance: powerUp, price: 0 };
    const row = catalog.upgradeOdds.get(statsCode(target.grade, target.level));
    const column = upgradeColumn(material.grade, material.level);
    const chance = row?.[column];
    const price = row?.[`${column}Price`];
    if (chance === undefined || price === undefined)
      return yield* Effect.die(`no odds for ${column}`);
    return { chance, price };
  });

  const pay = (player: Player, amount: number, reason: string) =>
    Effect.catchTag(wallet.spend(player, "rhythm_point", amount, reason), "InsufficientFunds", () =>
      Effect.fail(refuse("not enough rhythm points")),
    );

  /**
   * Uses up cards one after another, each with its own chance of raising the target by a level. Every attempt keeps the
   * odds of the starting level, which are the ones the player saw. Cards left over at the top level are not used.
   */
  const levelUp = Effect.fn("Upgrades.levelUp")(function* (
    player: Player,
    targetId: number,
    materialIds: ReadonlyArray<number>,
  ) {
    const target = yield* findTarget(player, targetId);
    const top = maxLevel(target.grade);
    if (target.level >= top) return yield* refuse("already at the highest level");
    if (materialIds.includes(targetId)) return yield* refuse("a card cannot be used on itself");
    const found = new Map(
      (yield* cards.findSpendable(player, materialIds)).map((card) => [card.id, card]),
    );

    const attempts: Array<{
      readonly id: number;
      readonly chance: number;
      readonly price: number;
      readonly isSuccess: boolean;
    }> = [];
    let level = target.level;
    for (const id of materialIds) {
      const material = found.get(id);
      if (material === undefined || level >= top) break;
      const odds = yield* oddsOf(target, material);
      const isSuccess = yield* dice.succeeds(odds.chance);
      if (isSuccess) level += 1;
      attempts.push({ id, ...odds, isSuccess });
    }

    const subject = `upgrade:${target.id}`;
    yield* pay(
      player,
      attempts.reduce((sum, { price }) => sum + price, 0),
      subject,
    );
    yield* cards.remove(attempts.map(({ id }) => id));
    yield* db
      .insert(rolls)
      .values({ playerId: player.id, subject, detail: { from: target, attempts } })
      .pipe(Effect.orDie);
    const card = yield* cards.transform(target, {
      cardCode: target.cardCode,
      grade: target.grade,
      level,
    });
    return { card, attempts };
  });

  /** Merges two cards of the same member, grade and top level into the next grade. This always works. */
  const gradeUp = Effect.fn("Upgrades.gradeUp")(function* (
    player: Player,
    targetId: number,
    materialId: number,
  ) {
    const target = yield* findTarget(player, targetId);
    if (target.grade === GRADE.R || target.level < maxLevel(target.grade))
      return yield* refuse("not ready for the next grade");
    if (materialId === targetId) return yield* refuse("a card cannot be used on itself");
    const [material] = yield* cards.findSpendable(player, [materialId]);
    const isMatch =
      material !== undefined &&
      material.grade === target.grade &&
      material.level === target.level &&
      cards.slotOf(material.cardCode) === cards.slotOf(target.cardCode);
    if (!isMatch) return yield* refuse("the two cards do not match");

    yield* pay(player, (yield* oddsOf(target, material)).price, `grade:${target.id}`);
    yield* cards.remove([material.id]);
    return yield* cards.transform(target, {
      cardCode: target.cardCode,
      grade: nextGrade(target.grade),
      level: 1,
    });
  });

  /** Swaps the picture for a random other theme of the same member. The card keeps its strength. */
  const changeTheme = Effect.fn("Upgrades.changeTheme")(function* (
    player: Player,
    targetId: number,
  ) {
    const target = yield* findTarget(player, targetId);
    if (target.isLocked) return yield* refuse("the card is locked");
    if (player.themeChangers < 1)
      return yield* new GameError({ code: GameCode.NoThemeChanger, reason: "no theme changer" });

    const weightOf = (theme: number) => catalog.themes.get(theme)?.themePercentage ?? 0;
    const current = catalog.cards.get(target.cardCode);
    const known = yield* live.knownCards;
    const candidates = [...catalog.cards.values()].filter(
      (card) =>
        known.has(card.code) &&
        card.artistID === current?.artistID &&
        card.type === current.type &&
        card.theme !== current.theme &&
        weightOf(card.theme) > 0,
    );
    if (candidates.length === 0)
      return yield* new GameError({ code: GameCode.NoOtherTheme, reason: "only one theme" });

    const chosen = yield* dice.pick(candidates, (card) => weightOf(card.theme));
    yield* db
      .update(players)
      .set({ themeChangers: sql`${players.themeChangers} - 1` })
      .where(eq(players.id, player.id))
      .pipe(Effect.orDie);
    return yield* cards.transform(target, {
      cardCode: chosen.code,
      grade: target.grade,
      level: target.level,
    });
  });

  return { levelUp, gradeUp, changeTheme };
});

export class Upgrades extends Context.Service<Upgrades, Effect.Success<typeof make>>()(
  "@sslo/server/cards/Upgrades",
) {
  static readonly layer = Layer.effect(Upgrades, make);
}
