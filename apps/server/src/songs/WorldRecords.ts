import { Database } from "@sslo/database/Database";
import { cards, monthlyScores, players } from "@sslo/database/schema";
import { and, asc, between, desc, eq, inArray, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Months } from "./Songs.ts";

/** What the client calls the time without a season. */
export const NO_SEASON = -1;

const RANKING_SIZE = 100;

/** Only songs with this score earn the reward of a season. The client has it with each song, and all have the same. */
export const WORLD_RECORD_SCORE = 3_500_000;

/** A quarter in which every song has a ranking of its own. */
export type Season = {
  readonly code: number;
  readonly startsAt: number;
  /** The last moment of the season. */
  readonly endsAt: number;
  /** Seasons are made of whole months, so the best scores of the months are all that a ranking needs. */
  readonly months: Months;
  /** For each song. */
  readonly diamonds: number;
  readonly mostSongs: number;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;

  const seasons = Array.from(
    catalog.seasons.values(),
    ({ seasonCode, startAt, endAt, quantity1, rewardAchieveCount }): Season => ({
      code: seasonCode,
      startsAt: startAt,
      endsAt: endAt,
      months: {
        first: KoreanTime.month(KoreanTime.at(startAt)),
        last: KoreanTime.month(KoreanTime.at(endAt)),
      },
      diamonds: quantity1,
      mostSongs: rewardAchieveCount,
    }),
  );

  /** The seasons that have begun, also those that are over. The client only asks for these. */
  const begun = Effect.map(DateTime.now, ({ epochMilliseconds: time }) =>
    seasons.filter(({ startsAt }) => startsAt <= time),
  );
  const over = Effect.map(DateTime.now, ({ epochMilliseconds: time }) =>
    seasons.filter(({ endsAt }) => endsAt < time),
  );
  /** Undefined when none is running. The client then shows the best scores ever. */
  const current = Effect.map(DateTime.now, ({ epochMilliseconds: time }) =>
    seasons.find(({ startsAt, endsAt }) => startsAt <= time && time <= endsAt),
  );

  /** The best result of each player for some songs, in the months of a season or ever. */
  const bestOf = (songCodes: ReadonlyArray<number>, months: Months | undefined) =>
    db
      .selectDistinctOn([monthlyScores.songCode, monthlyScores.playerId])
      .from(monthlyScores)
      .where(
        and(
          inArray(monthlyScores.songCode, songCodes),
          months && between(monthlyScores.month, months.first, months.last),
        ),
      )
      .orderBy(
        monthlyScores.songCode,
        monthlyScores.playerId,
        desc(monthlyScores.score),
        asc(monthlyScores.updatedAt),
      )
      .as("best");

  /** The hundred best players of a song, in a season or ever. */
  const ranking = Effect.fn("WorldRecords.ranking")(function* (
    songCode: number,
    months: Months | undefined,
  ) {
    const best = bestOf([songCode], months);
    return yield* db
      .select({
        player: players,
        leader: cards,
        score: best.score,
        updatedAt: best.updatedAt,
        deck: best.deck,
      })
      .from(best)
      .innerJoin(players, eq(players.id, best.playerId))
      .leftJoin(cards, eq(cards.id, players.leaderCardId))
      .orderBy(desc(best.score), asc(best.updatedAt), asc(best.playerId))
      .limit(RANKING_SIZE);
  }, Effect.orDie);

  /** The player's best result for each song in a season, with the place among all players, from 1 on. */
  const placesOf = Effect.fn("WorldRecords.placesOf")(function* (
    playerId: number,
    { months }: Season,
  ) {
    const played = yield* db
      .selectDistinct({ songCode: monthlyScores.songCode })
      .from(monthlyScores)
      .where(
        and(
          eq(monthlyScores.playerId, playerId),
          between(monthlyScores.month, months.first, months.last),
        ),
      );
    if (played.length === 0) return [];
    const best = bestOf(
      played.map(({ songCode }) => songCode),
      months,
    );
    const ranked = db
      .select({
        playerId: best.playerId,
        songCode: best.songCode,
        month: best.month,
        score: best.score,
        difficulty: best.difficulty,
        stars: best.stars,
        deck: best.deck,
        updatedAt: best.updatedAt,
        place:
          sql<number>`(row_number() over (partition by ${best.songCode} order by ${best.score} desc, ${best.updatedAt}, ${best.playerId}))::int`.as(
            "place",
          ),
        /** Whether nobody has a higher score. */
        isTop:
          sql<boolean>`${best.score} = max(${best.score}) over (partition by ${best.songCode})`.as(
            "is_top",
          ),
      })
      .from(best)
      .as("ranked");
    return yield* db.select().from(ranked).where(eq(ranked.playerId, playerId));
  }, Effect.orDie);

  type Place = Effect.Success<ReturnType<typeof placesOf>>[number];

  /**
   * How many songs earn the reward of a season. The game promises it to the first hundred players of each song, to
   * everybody with the same score as the first one, and for a limited number of songs.
   */
  const rewardedSongs = (places: ReadonlyArray<Place>, { mostSongs }: Season): number =>
    Math.min(
      mostSongs,
      places.filter(
        ({ score, place, isTop }) =>
          score >= WORLD_RECORD_SCORE && (place <= RANKING_SIZE || isTop),
      ).length,
    );

  return { begun, current, over, ranking, placesOf, rewardedSongs };
});

/** The best players of each song: in a season, which lasts for a quarter, and ever. */
export class WorldRecords extends Context.Service<WorldRecords, Effect.Success<typeof make>>()(
  "@sslo/server/songs/WorldRecords",
) {
  static readonly layer = Layer.effect(WorldRecords, make);
}
