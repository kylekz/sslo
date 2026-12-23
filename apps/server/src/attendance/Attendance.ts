import { and, eq, gte, min, or, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { Database } from "../db/Database.ts";
import { attendance, attendanceBonuses, playTime, playTimeRewards, sessions } from "../db/schema.ts";
import { prizeByIcon } from "../economy/gifts.ts";
import { Rewards } from "../economy/Rewards.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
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
    Array.from(catalog.playTime.values(), (row) => [row.code, { minutes: row.minutes, prize: prizeByIcon(row.icon, row.quantity) }]),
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
    return { days, streak, today };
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
      return yield* new GameError({ code: GameCode.AlreadyAttended, reason: "already attended today" });
    }
    const reason = `attendance:${KoreanTime.day(now)}`;
    const daily = yield* rewards.give(player, DAY_TAG, calendar.get(`${year}-${month}-${day}`) ?? [], reason);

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

  /**
   * The client counts how long the game is open. We only know when the player was first here today, so this is the
   * longest it can have been.
   */
  const minutesToday = Effect.fnUntraced(function* (playerId: number) {
    const now = yield* KoreanTime.now;
    const midnight = KoreanTime.startOfDay(now);
    const [first] = yield* db
      .select({ at: min(sessions.createdAt) })
      .from(sessions)
      .where(and(eq(sessions.playerId, playerId), or(eq(sessions.isReplaced, false), gte(sessions.createdAt, midnight))))
      .pipe(Effect.orDie);
    const since = Math.max(midnight.getTime(), first?.at?.getTime() ?? now.epochMilliseconds);
    return (now.epochMilliseconds - since + CLOCK_DIFFERENCE_MS) / MS_PER_MINUTE;
  });

  const findDueStep = Effect.fnUntraced(function* (playerId: number, number: number) {
    const step = playTimeSteps.get(number);
    return step !== undefined && (yield* minutesToday(playerId)) >= step.minutes ? step : undefined;
  });

  /** Ignores a time that cannot have passed. The game would restart on an error, and nothing is lost yet. */
  const savePlayTime = Effect.fn("Attendance.savePlayTime")(function* (player: Player, number: number) {
    if ((yield* findDueStep(player.id, number)) === undefined) return;
    yield* db
      .insert(playTime)
      .values({ playerId: player.id, day: KoreanTime.day(yield* KoreanTime.now), reached: number })
      .onConflictDoUpdate({
        target: [playTime.playerId, playTime.day],
        set: { reached: sql`greatest(${playTime.reached}, excluded.reached)` },
      })
      .pipe(Effect.orDie);
  });

  /** The longest reward reached today, or 0. */
  const reachedPlayTime = Effect.fn("Attendance.reachedPlayTime")(function* (playerId: number) {
    const day = KoreanTime.day(yield* KoreanTime.now);
    const [row] = yield* db
      .select()
      .from(playTime)
      .where(and(eq(playTime.playerId, playerId), eq(playTime.day, day)))
      .pipe(Effect.orDie);
    return row?.reached ?? 0;
  });

  const claimPlayTime = Effect.fn("Attendance.claimPlayTime")(function* (player: Player, number: number) {
    const step = yield* findDueStep(player.id, number);
    if (step === undefined) {
      return yield* new GameError({ code: GameCode.Generic, reason: `play time reward ${number} is not due` });
    }
    const day = KoreanTime.day(yield* KoreanTime.now);
    const claimed = yield* db
      .insert(playTimeRewards)
      .values({ playerId: player.id, day, reward: number })
      .onConflictDoNothing()
      .returning()
      .pipe(Effect.orDie);
    if (claimed.length === 0) {
      return yield* new GameError({ code: GameCode.AlreadyAttended, reason: `play time reward ${number} was claimed` });
    }
    return yield* rewards.give(player, "playtimeReward", [step.prize], `playtime:${day}:${number}`);
  });

  return { status, attend, claimedPlayTime, savePlayTime, reachedPlayTime, claimPlayTime };
});

export class Attendance extends Context.Service<Attendance, Effect.Success<typeof make>>()(
  "@sslo/server/attendance/Attendance",
) {
  static readonly layer = Layer.effect(Attendance, make);
}
