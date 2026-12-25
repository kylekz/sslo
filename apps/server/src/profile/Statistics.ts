import { Database } from "@sslo/database/Database";
import { attendance, monthlyScores, plays } from "@sslo/database/schema";
import { and, desc, eq, gte, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { LiveContent } from "../content/LiveContent.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { MONTHLY_RECORD_SCORE, noteCount } from "../songs/scoring.ts";

/**
 * The client's own numbers. It never shows what we would send for the others: it takes the best score and the card of the
 * week from the league, and works out the best card book by itself.
 */
const STATISTIC = {
  MostPlayedSong: 1,
  AllSuperPerfectSongs: 3,
  Plays: 4,
  RecordSongs: 5,
  DaysAttended: 6,
} as const;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;

  /** What a player did this week and this month, for their profile. All of it comes from the songs and days we stored. */
  const list = Effect.fn("Statistics.list")(function* (playerId: number) {
    const now = yield* KoreanTime.now;
    const updatedAt = now.epochMilliseconds;
    const week = KoreanTime.weekBounds(KoreanTime.week(now));
    const month = KoreanTime.month(now);
    const thisMonth = KoreanTime.monthBounds(month);
    const isTheirs = and(
      eq(plays.playerId, playerId),
      eq(plays.isRehearsal, false),
      isNotNull(plays.completedAt),
      isNull(plays.rejection),
    );

    const [mostPlayed] = yield* db
      .select({ songCode: plays.songCode, count: sql<number>`count(*)::int` })
      .from(plays)
      .where(and(isTheirs, gte(plays.completedAt, week.start), lt(plays.completedAt, week.end)))
      .groupBy(plays.songCode)
      .orderBy(desc(sql`count(*)`), desc(max(plays.completedAt)))
      .limit(1);
    const played = yield* db
      .select({
        songCode: plays.songCode,
        difficulty: plays.difficulty,
        count: sql<number>`count(*)::int`,
        superPerfect: max(plays.superPerfect),
      })
      .from(plays)
      .where(and(isTheirs, gte(plays.completedAt, thisMonth.start)))
      .groupBy(plays.songCode, plays.difficulty);
    const songs = yield* live.knownSongs;
    const flawless = played.filter(({ songCode, difficulty, superPerfect }) => {
      const song = songs.get(songCode);
      return song !== undefined && superPerfect === noteCount(song, difficulty);
    });
    const recordSongs = yield* db.$count(
      monthlyScores,
      and(
        eq(monthlyScores.playerId, playerId),
        eq(monthlyScores.month, month),
        gte(monthlyScores.score, MONTHLY_RECORD_SCORE),
      ),
    );
    const daysAttended = yield* db.$count(
      attendance,
      and(
        eq(attendance.playerId, playerId),
        gte(attendance.day, KoreanTime.day(DateTime.startOf(now, "month"))),
      ),
    );

    const row = (type: number, value: number, end: Date, target = "") => ({
      category: 0,
      type,
      target,
      value,
      updatedAt,
      endAt: end.getTime(),
    });
    return [
      ...(mostPlayed === undefined
        ? []
        : [row(STATISTIC.MostPlayedSong, mostPlayed.count, week.end, `${mostPlayed.songCode}`)]),
      row(
        STATISTIC.AllSuperPerfectSongs,
        new Set(flawless.map(({ songCode }) => songCode)).size,
        thisMonth.end,
      ),
      row(
        STATISTIC.Plays,
        played.reduce((sum, { count }) => sum + count, 0),
        thisMonth.end,
      ),
      row(STATISTIC.RecordSongs, recordSongs, thisMonth.end),
      row(STATISTIC.DaysAttended, daysAttended, thisMonth.end),
    ];
  }, Effect.orDie);

  return { list };
});

export class Statistics extends Context.Service<Statistics, Effect.Success<typeof make>>()(
  "@sslo/server/profile/Statistics",
) {
  static readonly layer = Layer.effect(Statistics, make);
}
