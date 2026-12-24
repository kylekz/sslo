import type { Difficulty } from "@sslo/database/types";
import { Effect, Schema } from "effect";
import { RewardItem, rewardView } from "../economy/rewardView.ts";
import { Collecting } from "../events/Collecting.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import { Missions } from "../missions/Missions.ts";
import { Favorites } from "./Favorites.ts";
import { deckView, starGrade } from "./scoring.ts";
import { Songs } from "./Songs.ts";

const Difficulty = Schema.Literals([0, 1, 2]);
const FavoriteCodes = Schema.fromJsonString(
  Schema.Array(Schema.Int).check(Schema.isMaxLength(1_000)),
);
const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 32_767 }));
const Score = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2_147_483_647 }));

const start = (isRehearsal: boolean) =>
  Effect.fnUntraced(function* ([songCode, difficulty]: readonly [number, Difficulty]) {
    const play = yield* (yield* Songs).start(
      yield* LockedPlayer,
      songCode,
      difficulty,
      isRehearsal,
    );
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

/** Play ID, score, miss, good, perfect, super perfect, longest combo, leader card, challenge, event items. */
const result = [
  Schema.Int,
  Score,
  Count,
  Count,
  Count,
  Count,
  Count,
  Schema.Int,
  Schema.Boolean,
  Count,
] as const;

const complete = Effect.fnUntraced(function* ([
  playId,
  score,
  miss,
  good,
  perfect,
  superPerfect,
  maxCombo,
  leaderId,
  _isChallenge,
  eventItems,
]: Schema.Tuple<typeof result>["Type"]) {
  const player = yield* LockedPlayer;
  const outcome = { score, miss, good, perfect, superPerfect, maxCombo };
  const { play, isNew } = yield* (yield* Songs).complete(player, playId, outcome, leaderId);
  if (isNew)
    yield* (yield* Missions).record(player.id, {
      kind: "song_cleared",
      songCode: play.songCode,
      groupCode: play.groupCode,
    });
  // The client takes this as the new number of items it has, unless it is 0
  const ticketCount = yield* (yield* Collecting).collect(player.id, play, isNew ? eventItems : 0);
  const rewards = [
    rewardView("clearReward", RewardItem.RhythmPoints, play.rhythmPoints),
    rewardView("leagueBonus", RewardItem.RhythmPoints, play.leagueBonus),
  ];
  return reply({
    firstClearReward: null,
    gotchaCardObjectID: 0,
    challenge: null,
    transactionID: playId,
    ticketCount,
    reward: rewards.filter(({ quantity }) => quantity > 0),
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
      const songs = yield* Songs;
      const { id } = yield* CurrentPlayer;
      const month = KoreanTime.month(yield* KoreanTime.now);
      const bySong = Map.groupBy(yield* songs.stars(id), (row) => row.songCode);
      const scores = new Map(
        (yield* songs.bestScores(id, month)).map((row) => [row.songCode, row]),
      );
      const musicList = Array.from(bySong, ([songCode, rows]) => {
        const at = (difficulty: Difficulty) => rows.find((row) => row.difficulty === difficulty);
        const grade = (difficulty: Difficulty) => {
          const row = at(difficulty);
          return row === undefined ? null : starGrade(difficulty, row.stars);
        };
        const updatedAt = Math.max(...rows.map((row) => row.updatedAt.getTime()));
        return {
          musicID: songCode,
          highscore: scores.get(songCode)?.inMonth ?? 0,
          worldRecordHighscore: scores.get(songCode)?.ever ?? 0,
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
      const records = yield* (yield* Songs).records((yield* CurrentPlayer).id, songCode);
      const myRecordList = records
        .filter((row) => Math.floor(row.month / 100) === year)
        .map((row) => ({
          musicID: row.songCode,
          highscore: row.score,
          easyScoreGrade: row.difficulty === 0 ? starGrade(0, row.stars) : null,
          normalScoreGrade: row.difficulty === 1 ? starGrade(1, row.stars) : null,
          hardScoreGrade: row.difficulty === 2 ? starGrade(2, row.stars) : null,
          updatedAt: row.updatedAt.getTime(),
          yearMonth: `${row.month}`,
          cards: deckView(row.deck),
        }));
      return reply({ myRecordList });
    }),
  ),

  playerCall(
    "Game.getFavorites",
    [],
    Effect.fnUntraced(function* () {
      const favorites = yield* Favorites;
      const { id } = yield* CurrentPlayer;
      const { songs, groups } = yield* favorites.list(id);
      const counts = (yield* favorites.playCounts(id)).map(({ songCode, count }) => ({
        musicID: songCode,
        count,
      }));
      return reply({
        code: 0,
        linkeds: songs,
        groups,
        plays: counts,
        prevPlayGroups: [],
        prevPlays: counts,
        prevPlayAlls: [],
        prevLinkedAlls: [],
      });
    }),
  ),
  playerTransaction(
    "Game.setFavorites",
    [FavoriteCodes, FavoriteCodes, FavoriteCodes, FavoriteCodes],
    Effect.fnUntraced(function* ([addedSongs, addedGroups, removedSongs, removedGroups]) {
      const favorites = yield* Favorites;
      const { id } = yield* LockedPlayer;
      yield* favorites.add(id, "song", addedSongs);
      yield* favorites.add(id, "group", addedGroups);
      yield* favorites.remove(id, "song", removedSongs);
      yield* favorites.remove(id, "group", removedGroups);
      return reply();
    }),
  ),

  /** A second reward for watching an ad, which the patched game cannot show. */
  playerCall("Game.provideRewardAgain", [], () =>
    Effect.fail(new GameError({ code: GameCode.AdsUnavailable, reason: "ads are off" })),
  ),
];
