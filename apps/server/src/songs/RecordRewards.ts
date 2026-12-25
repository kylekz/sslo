import type { Prize } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { monthlyScores, recordRewards } from "@sslo/database/schema";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { Catalog } from "../catalog/Catalog.ts";
import { prizeByIcon } from "../economy/originalPrizes.ts";
import { Rewards } from "../economy/Rewards.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Message } from "../mail/Mailbox.ts";
import { Players } from "../players/Players.ts";
import { MONTHLY_RECORD_SCORE } from "./scoring.ts";
import { type Season, WORLD_RECORD_SCORE, WorldRecords } from "./WorldRecords.ts";

/** Something that is over, and whose reward the player has not got yet. */
type Unpaid =
  | { readonly kind: "month"; readonly period: number; readonly songs: number }
  | { readonly kind: "season"; readonly period: number; readonly season: Season };

const MONTH_NAME = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "Asia/Seoul",
});
const nameOf = (month: number): string => MONTH_NAME.format(KoreanTime.monthBounds(month).start);

const countSongs = (songs: number): string => (songs === 1 ? "1 song" : `${songs} songs`);

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { monthlyRewards } = yield* Catalog;
  const players = yield* Players;
  const rewards = yield* Rewards;
  const records = yield* WorldRecords;

  // Looked up while starting, so a reward we do not know stops the server instead of a player's mailbox
  const tiers = Map.groupBy(
    Array.from(monthlyRewards.values(), (row) => ({
      month: KoreanTime.month(KoreanTime.at(row.startAt)),
      from: row.clearMusicMin,
      to: row.clearMusicMax,
      prizes: [
        prizeByIcon(row.icon1, row.quantity1),
        prizeByIcon(row.icon2, row.quantity2),
        prizeByIcon(row.icon3, row.quantity3),
      ],
    })),
    ({ month }) => month,
  );

  const findUnpaid = Effect.fnUntraced(function* (playerId: number) {
    const isWorldRecord = gte(monthlyScores.score, WORLD_RECORD_SCORE);
    const reached = yield* db
      .select({
        month: monthlyScores.month,
        songs: sql<number>`count(*)::int`,
        worldRecords: sql<number>`(count(*) filter (where ${isWorldRecord}))::int`,
      })
      .from(monthlyScores)
      .where(
        and(
          eq(monthlyScores.playerId, playerId),
          gte(monthlyScores.score, MONTHLY_RECORD_SCORE),
          lt(monthlyScores.month, KoreanTime.month(yield* KoreanTime.now)),
        ),
      )
      .groupBy(monthlyScores.month)
      .pipe(Effect.orDie);
    if (reached.length === 0) return [];
    const months = reached
      .filter(({ month }) => tiers.has(month))
      .map(({ month, songs }): Unpaid => ({ kind: "month", period: month, songs }));
    const seasons = (yield* records.over)
      .filter(({ months: { first, last } }) =>
        reached.some(
          ({ month, worldRecords }) => month >= first && month <= last && worldRecords > 0,
        ),
      )
      .map((season): Unpaid => ({ kind: "season", period: season.code, season }));
    const paid = yield* db
      .select()
      .from(recordRewards)
      .where(eq(recordRewards.playerId, playerId))
      .pipe(Effect.orDie);
    return [...months, ...seasons].filter(
      ({ kind, period }) => !paid.some((row) => row.kind === kind && row.period === period),
    );
  });

  const rewardFor = Effect.fnUntraced(function* (
    playerId: number,
    unpaid: Unpaid,
  ): Effect.fn.Return<{ prizes: ReadonlyArray<Prize>; words: Omit<Message, "gift"> }> {
    switch (unpaid.kind) {
      case "month": {
        const { period, songs } = unpaid;
        const tier = tiers.get(period)?.find(({ from, to }) => songs >= from && songs <= to);
        return {
          prizes: tier?.prizes ?? [],
          words: {
            subject: `Monthly record, ${nameOf(period)}`,
            description: `You reached ${MONTHLY_RECORD_SCORE.toLocaleString("en")} points in ${countSongs(songs)}.`,
          },
        };
      }
      case "season": {
        const { season } = unpaid;
        const songs = records.rewardedSongs(yield* records.placesOf(playerId, season), season);
        return {
          prizes:
            songs === 0
              ? []
              : [{ kind: "currency", currency: "diamond", quantity: songs * season.diamonds }],
          words: {
            // The list in the mailbox cuts off longer ones
            subject: `World Record until ${nameOf(season.months.last)}`,
            description: `You were one of the best players in ${countSongs(songs)}.`,
          },
        };
      }
    }
  });

  /**
   * Sends the rewards for months and seasons that are over to the mailbox. The game has no call for them. Like the
   * rewards that nobody took from a star pass, they wait until the player's game asks for the mailbox.
   */
  const settle = Effect.fn("RecordRewards.settle")(
    function* (playerId: number) {
      if ((yield* findUnpaid(playerId)).length === 0) return;
      yield* players.exclusively(
        playerId,
        Effect.fnUntraced(function* ({ id }) {
          const createdAt = DateTime.toDateUtc(yield* DateTime.now);
          // Another server can have been faster
          for (const unpaid of yield* findUnpaid(id)) {
            const { kind, period } = unpaid;
            yield* db.insert(recordRewards).values({ playerId: id, kind, period, createdAt });
            const { prizes, words } = yield* rewardFor(id, unpaid);
            if (prizes.length > 0) yield* rewards.leave(id, prizes, () => words);
          }
        }, Effect.orDie),
      );
    },
    // Nobody should lose their mailbox and the lobby over this. The next time, it tries again
    Effect.catchCause((cause) => Effect.logError("Rewards for records were not sent", cause)),
  );

  return { settle };
});

/** What players get for the songs of a month, and for their places in a season of world records. */
export class RecordRewards extends Context.Service<RecordRewards, Effect.Success<typeof make>>()(
  "@sslo/server/songs/RecordRewards",
) {
  static readonly layer = Layer.effect(RecordRewards, make);
}
