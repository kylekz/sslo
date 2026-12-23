import { and, eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Database } from "../db/Database.ts";
import { monthlyScores, songStars } from "../db/schema.ts";
import { CurrentPlayer, LockedPlayer, playerCall, playerTransaction, reply } from "../game/GameCall.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { Songs } from "./Songs.ts";
import { starGrade, type Difficulty } from "./scoring.ts";

const Difficulty = Schema.Literals([0, 1, 2]);
const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 32_767 }));
const Score = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2_147_483_647 }));

const start = (isRehearsal: boolean) =>
  Effect.fnUntraced(function* ([songCode, difficulty]: readonly [number, Difficulty]) {
    const play = yield* (yield* Songs).start(yield* LockedPlayer, songCode, difficulty, isRehearsal);
    return reply({
      /** Despite its name, the client stores this as the ID of the play and sends it back with the result. */
      musicID: play.id,
      challenge: null,
      yearMonth: KoreanTime.month(yield* KoreanTime.now),
      startedAt: play.startedAt.getTime(),
      simpleNotice: [],
      version: 0,
    });
  });

/** Play ID, score, miss, good, perfect, super perfect, longest combo, leader card. */
const result = [Schema.Int, Score, Count, Count, Count, Count, Count, Schema.Int] as const;

const FREE_RHYTHM_POINTS = 10;

const complete = Effect.fnUntraced(function* ([playId, score, miss, good, perfect, superPerfect, maxCombo]: readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]) {
  const { id } = yield* CurrentPlayer;
  const outcome = { score, miss, good, perfect, superPerfect, maxCombo };
  const { rhythmPoints } = yield* (yield* Songs).complete(id, playId, outcome, []);
  const reward = { tag: "clearReward", item: FREE_RHYTHM_POINTS, quantity: rhythmPoints, context: [], providableItemCode: 0 };
  return reply({
    firstClearReward: null,
    gotchaCardObjectID: 0,
    challenge: null,
    transactionID: playId,
    ticketCount: 0,
    reward: rhythmPoints > 0 ? [reward] : [],
  });
});

export const songCalls = [
  playerTransaction("Game.stageStart", [Schema.Int, Difficulty], start(false)),
  playerTransaction("Game.rehearsalStageStart", [Schema.Int, Difficulty], start(true)),
  playerTransaction("Game.stageComplete", result, complete),
  playerTransaction("Game.rehearsalStageComplete", result, complete),

  /** Stars and this month's best scores for every song the player has finished. */
  playerCall(
    "Game.getStageStatus",
    [],
    Effect.fnUntraced(function* () {
      const { db } = yield* Database;
      const { id } = yield* CurrentPlayer;
      const month = KoreanTime.month(yield* KoreanTime.now);
      const stars = yield* db.select().from(songStars).where(eq(songStars.playerId, id)).pipe(Effect.orDie);
      const scores = yield* db
        .select()
        .from(monthlyScores)
        .where(and(eq(monthlyScores.playerId, id), eq(monthlyScores.month, month)))
        .pipe(Effect.orDie);
      const best = new Map(scores.map((row) => [row.songCode, row.score]));
      const bySong = Map.groupBy(stars, (row) => row.songCode);
      const musicList = Array.from(bySong, ([songCode, rows]) => {
        const at = (difficulty: Difficulty) => rows.find((row) => row.difficulty === difficulty);
        const grade = (difficulty: Difficulty) => {
          const row = at(difficulty);
          return row === undefined ? null : starGrade(difficulty, row.stars);
        };
        const updatedAt = Math.max(...rows.map((row) => row.updatedAt.getTime()));
        return {
          musicID: songCode,
          highscore: best.get(songCode) ?? 0,
          worldRecordHighscore: 0,
          worldrecordUpdatedAt: updatedAt,
          easyScoreGrade: grade(0),
          normalScoreGrade: grade(1),
          hardScoreGrade: grade(2),
          updatedAt,
          seasonCode: -1,
          isForceUnlock: false,
          easyAllPerfect: at(0)?.isAllPerfect ?? null,
          normalAllPerfect: at(1)?.isAllPerfect ?? null,
          hardAllPerfect: at(2)?.isAllPerfect ?? null,
        };
      });
      return reply({ musicList, challenge: null, yearMonth: month });
    }),
  ),

  /** The best score of each month in one year. */
  playerCall(
    "Game.getMyRecords",
    [Schema.Int, Schema.FiniteFromString],
    Effect.fnUntraced(function* ([songCode, year]) {
      const { db } = yield* Database;
      const { id } = yield* CurrentPlayer;
      const rows = yield* db
        .select()
        .from(monthlyScores)
        .where(and(eq(monthlyScores.playerId, id), eq(monthlyScores.songCode, songCode)))
        .pipe(Effect.orDie);
      const myRecordList = rows
        .filter((row) => Math.floor(row.month / 100) === year)
        .map((row) => ({
          musicID: row.songCode,
          highscore: row.score,
          easyScoreGrade: row.difficulty === 0 ? starGrade(0, row.stars) : null,
          normalScoreGrade: row.difficulty === 1 ? starGrade(1, row.stars) : null,
          hardScoreGrade: row.difficulty === 2 ? starGrade(2, row.stars) : null,
          updatedAt: row.updatedAt.getTime(),
          yearMonth: `${row.month}`,
          cards: row.cards,
        }));
      return reply({ myRecordList });
    }),
  ),
];

