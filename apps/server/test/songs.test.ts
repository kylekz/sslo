import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { ledger, plays } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { GameCode } from "../src/game/GameError.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const SONG = 1;
const EASY = 0;

const start = Effect.fnUntraced(function* (player: TestPlayer) {
  const { code, result } = yield* player.call("Game.stageStart", SONG, EASY, 0, false);
  assert.strictEqual(code, GameCode.Ok);
  return (yield* Schema.decodeUnknownEffect(Schema.Struct({ musicID: Schema.Int }))(result))
    .musicID;
});

type Result = {
  score?: number;
  miss?: number;
  good?: number;
  perfect?: number;
  superPerfect?: number;
  maxCombo?: number;
};

/** A flawless run unless told otherwise. */
const finish = (player: TestPlayer, play: number, result: Result = {}) => {
  const {
    score = 900_000,
    miss = 0,
    good = 0,
    perfect = 0,
    superPerfect = 100 - miss - good - perfect,
    maxCombo = 100 - miss,
  } = result;
  return player.call(
    "Game.stageComplete",
    play,
    score,
    miss,
    good,
    perfect,
    superPerfect,
    maxCombo,
    0,
    false,
    0,
    0,
    0,
    0,
    "[]",
  );
};

const StageStatus = Schema.Struct({
  musicList: Schema.Array(Schema.Struct({ highscore: Schema.Int, easyScoreGrade: Schema.Int })),
});

layer(TestApp)("Songs", (it) => {
  it.effect("takes a headphone to play, and pays rhythm points for finishing", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      yield* setPlayer(player.id, { headphones: 30, headphoneChargedAt: new Date(0) });
      const play = yield* start(player);
      assert.strictEqual((yield* getPlayer(player.id)).headphones, 29);

      yield* TestClock.adjust("60 seconds");
      assert.strictEqual((yield* finish(player, play)).code, GameCode.Ok);
      // 900,000 / 15,000 + 165 + 2 * 18
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_261);
    }),
  );

  it.effect("pays nothing for results that the song does not allow", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      const cheat = Effect.fnUntraced(function* (seconds: number, result: Result) {
        const play = yield* start(player);
        yield* TestClock.adjust(`${seconds} seconds`);
        const { reward } = yield* resultOf(
          finish(player, play, result),
          Schema.Struct({ reward: RewardList }),
        );
        assert.deepStrictEqual(reward, []);
      });
      yield* cheat(20, {});
      yield* cheat(60, { superPerfect: 999 });
      yield* cheat(60, { score: 5_000_000 });
      assert.strictEqual(
        yield* codeOf(finish(player, yield* start(player), { score: -1 })),
        GameCode.Generic,
      );

      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_000);
      assert.deepStrictEqual(yield* resultOf(player.call("Game.getStageStatus"), StageStatus), {
        musicList: [],
      });
      const { db } = yield* Database;
      const rejected = yield* db.select().from(plays).where(eq(plays.playerId, player.id));
      assert.strictEqual(rejected.filter((play) => play.rejection !== null).length, 3);
    }),
  );

  it.effect("counts notes that are left out of a result as missed", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Omit");
      const play = yield* start(player);
      yield* TestClock.adjust("60 seconds");
      yield* finish(player, play, { superPerfect: 50, score: 1000 });
      const { musicList } = yield* resultOf(player.call("Game.getStageStatus"), StageStatus);
      assert.deepStrictEqual(musicList, [{ highscore: 1000, easyScoreGrade: 0 }]);
    }),
  );

  it.effect("pays for a play once, repeats the answer, and only to the player who started it", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      const thief = yield* newPlayer("Thief");
      const play = yield* start(player);
      yield* TestClock.adjust("60 seconds");
      assert.strictEqual(yield* codeOf(finish(thief, play)), GameCode.Generic);

      const Reply = Schema.Struct({ reward: RewardList });
      const replies = Array.from({ length: 8 }, () => resultOf(finish(player, play), Reply));
      const rewards = yield* Effect.all(replies, { concurrency: "unbounded" });
      assert.isTrue(rewards.every(({ reward }) => reward[0]?.quantity === 261));
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 10_261);
    }),
  );

  it.effect("never spends more headphones than the player has, even in parallel", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      yield* setPlayer(player.id, { headphones: 3 });
      const starts = Array.from({ length: 10 }, () =>
        player.call("Game.stageStart", SONG, EASY, 0, false),
      );
      const codes = yield* Effect.all(starts, { concurrency: "unbounded" });
      assert.strictEqual(codes.filter(({ code }) => code === GameCode.Ok).length, 3);
      assert.strictEqual((yield* getPlayer(player.id)).headphones, 0);
    }),
  );

  it.effect("keeps the best stars and score, and explains every balance in the ledger", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      yield* setPlayer(player.id, { headphones: 30, headphoneChargedAt: new Date(0) });
      for (const result of [{ miss: 3, score: 500 }, { score: 900 }, { miss: 50, score: 100 }]) {
        const play = yield* start(player);
        yield* TestClock.adjust("60 seconds");
        assert.strictEqual((yield* finish(player, play, result)).code, GameCode.Ok);
      }
      const { result } = yield* player.call("Game.getStageStatus");
      const { musicList } = yield* Schema.decodeUnknownEffect(
        Schema.Struct({
          musicList: Schema.Array(
            Schema.Struct({ highscore: Schema.Int, easyScoreGrade: Schema.Int }),
          ),
        }),
      )(result);
      assert.deepStrictEqual(musicList, [{ highscore: 900, easyScoreGrade: 2 }]);

      const { db } = yield* Database;
      const entries = yield* db.select().from(ledger).where(eq(ledger.playerId, player.id));
      const earned = entries
        .filter((entry) => entry.currency === "rhythm_point")
        .reduce((sum, entry) => sum + entry.change, 0);
      assert.strictEqual(earned, (yield* getPlayer(player.id)).rhythmPoints);
    }),
  );

  it.effect("shows the best score of this month next to the best one ever", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("KimLip");
      yield* playSong(player, { score: 900 });
      yield* TestClock.adjust("31 days");
      const later = yield* player.relogin;
      yield* playSong(later, { score: 500 });
      const Scores = Schema.Struct({
        musicList: Schema.Array(
          Schema.Struct({ highscore: Schema.Int, worldRecordHighscore: Schema.Int }),
        ),
      });
      const { musicList } = yield* resultOf(later.call("Game.getStageStatus"), Scores);
      assert.deepStrictEqual(musicList, [{ highscore: 500, worldRecordHighscore: 900 }]);
    }),
  );

  it.effect("lists the best score of each month in one year", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.UTC(1971, 0, 10));
      const player = yield* newPlayer("JinSoul");
      yield* playSong(player, { score: 700 });
      yield* playSong(player, { score: 900 });
      yield* TestClock.adjust("31 days");
      const later = yield* player.relogin;
      yield* playSong(later, { score: 500 });
      const records = (year: string) =>
        Effect.map(
          resultOf(
            later.call("Game.getMyRecords", SONG, year),
            Schema.Struct({
              myRecordList: Schema.Array(
                Schema.Struct({ highscore: Schema.Int, yearMonth: Schema.String }),
              ),
            }),
          ),
          ({ myRecordList }) => myRecordList.toSorted((a, b) => b.highscore - a.highscore),
        );
      assert.deepStrictEqual(yield* records("1971"), [
        { highscore: 900, yearMonth: "197101" },
        { highscore: 500, yearMonth: "197102" },
      ]);
      assert.deepStrictEqual(yield* records("1970"), []);
    }),
  );

  it.effect("takes a headphone for a rehearsal, but gives nothing for it", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Choerry");
      const before = yield* getPlayer(player.id);
      const { musicID } = yield* resultOf(
        player.call("Game.rehearsalStageStart", SONG, EASY, 0, false),
        Schema.Struct({ musicID: Schema.Int }),
      );
      yield* TestClock.adjust("60 seconds");
      const { reward } = yield* resultOf(
        player.call(
          "Game.rehearsalStageComplete",
          musicID,
          900_000,
          0,
          0,
          0,
          100,
          100,
          0,
          false,
          0,
        ),
        Schema.Struct({ reward: Schema.Array(Schema.Unknown) }),
      );
      assert.deepStrictEqual(reward, []);
      const after = yield* getPlayer(player.id);
      assert.strictEqual(after.headphones, before.headphones - 1);
      assert.strictEqual(after.rhythmPoints, before.rhythmPoints);
      const { musicList } = yield* resultOf(
        player.call("Game.getStageStatus"),
        Schema.Struct({ musicList: Schema.Array(Schema.Unknown) }),
      );
      assert.deepStrictEqual(musicList, []);
    }),
  );

  it.effect("remembers favourites, and ignores what does not exist", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      const set = (...lists: ReadonlyArray<ReadonlyArray<number>>) =>
        codeOf(player.call("Game.setFavorites", ...lists.map((codes) => JSON.stringify(codes))));
      const favourites = Effect.map(
        resultOf(
          player.call("Game.getFavorites"),
          Schema.Struct({
            linkeds: Schema.Array(Schema.Int),
            groups: Schema.Array(Schema.Int),
            plays: Schema.Array(Schema.Struct({ musicID: Schema.Int, count: Schema.Int })),
          }),
        ),
        ({ linkeds, groups, plays: counts }) => [linkeds, groups, counts],
      );
      assert.strictEqual(yield* set([SONG, 999], [1001, 7], [], []), GameCode.Ok);
      // The client sends the same again if the reply got lost
      assert.strictEqual(yield* set([SONG], [], [], []), GameCode.Ok);
      assert.deepStrictEqual(yield* favourites, [[SONG], [1001], []]);

      yield* playSong(player);
      yield* playSong(player);
      // A result that is not possible does not count
      const play = yield* start(player);
      yield* finish(player, play);
      assert.strictEqual(yield* set([], [], [SONG], [1001]), GameCode.Ok);
      assert.deepStrictEqual(yield* favourites, [[], [], [{ musicID: SONG, count: 2 }]]);
    }),
  );
});
