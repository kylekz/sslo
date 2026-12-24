import { Database } from "@sslo/database/Database";
import {
  attendance,
  attendanceBonuses,
  playTime,
  playTimeRewards,
  sessions,
} from "@sslo/database/schema";
import { and, eq, gte, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { prizeByIcon } from "../economy/originalPrizes.ts";
import { Rewards } from "../economy/Rewards.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { did } from "../missions/deeds.ts";
import type { Player } from "../players/Players.ts";

/** The client only shows rewards with exactly these tags. */
const DAY_TAG = "attendanceReward";
const STREAK_TAG = "attendanceConsecutiveReward";

const MS_PER_MINUTE = 60_000;

/** A phone's clock can run a little ahead of ours. */
const CLOCK_DIFFERENCE_MS = 10_000;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;
  const rewards = yield* Rewards;

  // Looked up while starting, so a reward we do not know stops the server instead of a player's claim
  const calendar = new Map(
    Array.from(catalog.attendance.values(), (row) => [
      `${row.year}-${row.month}-${row.day}`,
      row.rewards.map(({ icon, quantity }) => prizeByIcon(icon, quantity)),
    ]),
  );
  const bonuses = new Map(
    Array.from(catalog.attendanceBonuses.values(), (row) => [
      `${row.year}-${row.months}-${row.consecutive}`,
      prizeByIcon(row.icon, row.quantity),
    ]),
  );
  const playTimeSteps = new Map(
    Array.from(catalog.playTime.values(), (row) => [
      row.code,
      { minutes: row.minutes, prize: prizeByIcon(row.icon, row.quantity) },
    ]),
  );

  /** The days of this month the player attended, and how many of them in a row led up to today or yesterday. */
  const status = Effect.fn("Attendance.status")(function* (playerId: number) {
    const today = KoreanTime.day(yield* KoreanTime.now);
    const rows = yield* db
      .select({ day: attendance.day })
      .from(attendance)
      .where(and(eq(attendance.playerId, playerId), gte(attendance.day, `${today.slice(0, 7)}-01`)))
      .pipe(Effect.orDie);
    const days = new Set(rows.map(({ day }) => Number(day.slice(8))));
    const date = Number(today.slice(8));
    let last = days.has(date) ? date : date - 1;
    let streak = 0;
    while (days.has(last)) {
      streak += 1;
      last -= 1;
    }
    return { days, streak };
  });

  const attend = Effect.fn("Attendance.attend")(function* (player: Player) {
    const now = yield* KoreanTime.now;
    const { year, month, day } = DateTime.toParts(now);
    const inserted = yield* db
      .insert(attendance)
      .values({ playerId: player.id, day: KoreanTime.day(now) })
      .onConflictDoNothing()
      .returning()
      .pipe(Effect.orDie);
    if (inserted.length === 0) {
      return yield* new GameError({
        code: GameCode.AlreadyAttended,
        reason: "already attended today",
      });
    }
    yield* did({ kind: "attended" });
    const reason = `attendance:${KoreanTime.day(now)}`;
    const daily = yield* rewards.give(
      player,
      DAY_TAG,
      calendar.get(`${year}-${month}-${day}`) ?? [],
      reason,
    );

    const { streak } = yield* status(player.id);
    const bonus = bonuses.get(`${year}-${month}-${streak}`);
    if (bonus === undefined) return daily;
    const claimed = yield* db
      .insert(attendanceBonuses)
      .values({ playerId: player.id, month: KoreanTime.month(now), streak })
      .onConflictDoNothing()
      .returning()
      .pipe(Effect.orDie);
    // A streak that broke and grew again passes the same number twice
    if (claimed.length === 0) return daily;
    return [...daily, ...(yield* rewards.give(player, STREAK_TAG, [bonus], `${reason}:streak`))];
  });

  const claimedPlayTime = Effect.fn("Attendance.claimedPlayTime")(function* (playerId: number) {
    const day = KoreanTime.day(yield* KoreanTime.now);
    const rows = yield* db
      .select({ reward: playTimeRewards.reward })
      .from(playTimeRewards)
      .where(and(eq(playTimeRewards.playerId, playerId), eq(playTimeRewards.day, day)))
      .pipe(Effect.orDie);
    return new Set(rows.map(({ reward }) => reward));
  });

  const findDay = Effect.fnUntraced(function* (playerId: number) {
    const day = KoreanTime.day(yield* KoreanTime.now);
    const [row] = yield* db
      .select()
      .from(playTime)
      .where(and(eq(playTime.playerId, playerId), eq(playTime.day, day)))
      .pipe(Effect.orDie);
    return row;
  });

  /**
   * Remembers the first login of a day. Someone who already has a session may have been playing since midnight, and is
   * given the benefit of the doubt.
   */
  const startDay = Effect.fn("Attendance.startDay")(function* (playerId: number) {
    const now = yield* KoreanTime.now;
    const isActive =
      (yield* db.$count(
        sessions,
        and(eq(sessions.playerId, playerId), eq(sessions.isReplaced, false)),
      )) > 0;
    const startedAt = isActive ? KoreanTime.startOfDay(now) : DateTime.toDateUtc(now);
    yield* db
      .insert(playTime)
      .values({ playerId, day: KoreanTime.day(now), startedAt })
      .onConflictDoNothing();
  }, Effect.orDie);

  /** The longest the game can have been open today. Without a login today, the player has been here since midnight. */
  const minutesToday = Effect.fnUntraced(function* (playerId: number) {
    const now = yield* KoreanTime.now;
    const startedAt = (yield* findDay(playerId))?.startedAt ?? KoreanTime.startOfDay(now);
    return (now.epochMilliseconds - startedAt.getTime() + CLOCK_DIFFERENCE_MS) / MS_PER_MINUTE;
  });

  const findDueStep = Effect.fnUntraced(function* (playerId: number, number: number) {
    const step = playTimeSteps.get(number);
    return step !== undefined && (yield* minutesToday(playerId)) >= step.minutes ? step : undefined;
  });

  /** Ignores a time that cannot have passed. The game would restart on an error, and nothing is lost yet. */
  const savePlayTime = Effect.fn("Attendance.savePlayTime")(function* (
    player: Player,
    number: number,
  ) {
    if ((yield* findDueStep(player.id, number)) === undefined) return;
    const now = yield* KoreanTime.now;
    yield* db
      .insert(playTime)
      .values({
        playerId: player.id,
        day: KoreanTime.day(now),
        startedAt: KoreanTime.startOfDay(now),
        reached: number,
      })
      .onConflictDoUpdate({
        target: [playTime.playerId, playTime.day],
        set: { reached: sql`greatest(${playTime.reached}, excluded.reached)` },
      })
      .pipe(Effect.orDie);
  });

  /** The longest reward reached today, or 0. */
  const reachedPlayTime = Effect.fn("Attendance.reachedPlayTime")((playerId: number) =>
    Effect.map(findDay(playerId), (row) => row?.reached ?? 0),
  );

  const claimPlayTime = Effect.fn("Attendance.claimPlayTime")(function* (
    player: Player,
    number: number,
  ) {
    const step = yield* findDueStep(player.id, number);
    if (step === undefined) return yield* refuse(`play time reward ${number} is not due`);
    const day = KoreanTime.day(yield* KoreanTime.now);
    const claimed = yield* db
      .insert(playTimeRewards)
      .values({ playerId: player.id, day, reward: number })
      .onConflictDoNothing()
      .returning()
      .pipe(Effect.orDie);
    if (claimed.length === 0) {
      return yield* new GameError({
        code: GameCode.AlreadyAttended,
        reason: `play time reward ${number} was claimed`,
      });
    }
    return yield* rewards.give(player, "playtimeReward", [step.prize], `playtime:${day}:${number}`);
  });

  return {
    status,
    attend,
    claimedPlayTime,
    startDay,
    savePlayTime,
    reachedPlayTime,
    claimPlayTime,
  };
});

export class Attendance extends Context.Service<Attendance, Effect.Success<typeof make>>()(
  "@sslo/server/attendance/Attendance",
) {
  static readonly layer = Layer.effect(Attendance, make);
}
