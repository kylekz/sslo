import { Database } from "@sslo/database/Database";
import { cardBook, players } from "@sslo/database/schema";
import type { Grade } from "@sslo/database/types";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { RewardItem } from "../economy/rewardView.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Player } from "../players/Players.ts";

type AchievementType = 0 | 1;
const FOR_THEMES: AchievementType = 1;

type Entry = { readonly cardCode: number; readonly grade: Grade };

/** What a theme is worth once every member has a card of at least this grade. The amounts add up. */
const THEME_POINTS: ReadonlyArray<{ readonly grade: Grade; readonly points: number }> = [
  { grade: 0, points: 3 },
  { grade: 1, points: 5 },
  { grade: 2, points: 7 },
  { grade: 3, points: 10 },
  { grade: 4, points: 15 },
];

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const wallet = yield* Wallet;

  /** Which members have a card in each theme. Power-up cards are not collected. */
  const membersByTheme = new Map<number, Set<number>>();
  for (const card of catalog.cards.values()) {
    if (card.intensifyPercentage > 0) continue;
    const members = membersByTheme.get(card.theme) ?? new Set();
    membersByTheme.set(card.theme, members.add(card.artistID));
  }
  const groupByTheme = new Map(
    Array.from(catalog.cards.values(), (card) => [card.theme, card.groupID]),
  );

  const isCollectable = (cardCode: number) =>
    catalog.cards.get(cardCode)?.intensifyPercentage === 0;

  /** Remembers the best grade of each card. The client reports new cards too, but the server already knows them. */
  const record = Effect.fn("CardBook.record")(function* (
    playerId: number,
    added: ReadonlyArray<Entry>,
  ) {
    const best = new Map<number, Entry>();
    for (const { cardCode, grade } of added) {
      if (!isCollectable(cardCode)) continue;
      if (grade >= (best.get(cardCode)?.grade ?? 0)) best.set(cardCode, { cardCode, grade });
    }
    if (best.size === 0) return;
    yield* db
      .insert(cardBook)
      .values(Array.from(best.values(), (entry) => ({ playerId, ...entry })))
      .onConflictDoUpdate({
        target: [cardBook.playerId, cardBook.cardCode],
        set: { grade: sql`greatest(${cardBook.grade}, excluded.grade)` },
      })
      .pipe(Effect.orDie);
  });

  const entries = Effect.fn("CardBook.entries")((playerId: number) =>
    db.select().from(cardBook).where(eq(cardBook.playerId, playerId)).pipe(Effect.orDie),
  );

  const themePoints = (owned: ReadonlyArray<Entry>) => {
    const bestByTheme = new Map<number, Map<number, Grade>>();
    for (const { cardCode, grade } of owned) {
      const card = catalog.cards.get(cardCode);
      if (card === undefined || !membersByTheme.has(card.theme)) continue;
      const best = bestByTheme.get(card.theme) ?? new Map<number, Grade>();
      if (grade >= (best.get(card.artistID) ?? 0)) best.set(card.artistID, grade);
      bestByTheme.set(card.theme, best);
    }
    return Array.from(bestByTheme, ([themeID, best]) => {
      const isComplete = best.size === membersByTheme.get(themeID)?.size;
      const lowest = isComplete ? Math.min(...best.values()) : -1;
      const themePoint = THEME_POINTS.filter(({ grade }) => grade <= lowest).reduce(
        (sum, { points }) => sum + points,
        0,
      );
      return { groupID: groupByTheme.get(themeID), themeID, themePoint };
    });
  };

  /** Achievements pay once each, in order, for the number of cards or for theme points. */
  const claim = Effect.fn("CardBook.claim")(function* (
    player: Player,
    code: number,
    type: AchievementType,
  ) {
    const isForThemes = type === FOR_THEMES;
    const next = isForThemes ? player.nextThemeAchievement : player.nextCardAchievement;
    const achievement = catalog.achievements.get(code);
    if (code !== next || achievement?.collectionPointType !== type) {
      return yield* new GameError({
        code: GameCode.Generic,
        reason: `achievement ${code} is not the next one`,
      });
    }
    const owned = yield* entries(player.id);
    const points = isForThemes
      ? themePoints(owned).reduce((sum, { themePoint }) => sum + themePoint, 0)
      : owned.length;
    if (points < achievement.pointValue) {
      return yield* new GameError({
        code: GameCode.AchievementLocked,
        reason: `${points} points are not enough`,
      });
    }
    yield* db
      .update(players)
      .set(isForThemes ? { nextThemeAchievement: code + 1 } : { nextCardAchievement: code + 1 })
      .where(eq(players.id, player.id))
      .pipe(Effect.orDie);
    const quantity = achievement.rewardQuantity;
    yield* wallet.grant(
      player.id,
      isForThemes ? "rhythm_point" : "diamond",
      quantity,
      `achievement:${code}`,
    );
    return { item: isForThemes ? RewardItem.RhythmPoints : RewardItem.Diamonds, quantity };
  });

  return { record, entries, themePoints, claim };
});

export class CardBook extends Context.Service<CardBook, Effect.Success<typeof make>>()(
  "@sslo/server/cards/CardBook",
) {
  static readonly layer = Layer.effect(CardBook, make);
}
