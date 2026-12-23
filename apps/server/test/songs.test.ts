import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Database } from "../src/db/Database.ts";
import { ledger, players } from "../src/db/schema.ts";
import { GameCode } from "../src/game/GameError.ts";
import { newPlayer, TestApp } from "./TestApp.ts";

const SONG = 1;
const EASY = 0;

type TestPlayer = Effect.Success<ReturnType<typeof newPlayer>>;

const balance = Effect.fnUntraced(function* (id: number) {
  const { db } = yield* Database;
  const [player] = yield* db.select().from(players).where(eq(players.id, id));
  return player ?? (yield* Effect.die("no such player"));
});

const giveHeadphones = Effect.fnUntraced(function* (id: number, headphoneFree: number) {
  const { db } = yield* Database;
  yield* db.update(players).set({ headphoneFree, headphoneChargedAt: new Date(0) }).where(eq(players.id, id));
});

const start = Effect.fnUntraced(function* (player: TestPlayer) {
  const { code, result } = yield* player.call("Game.stageStart", SONG, EASY, 0, false);
  assert.strictEqual(code, GameCode.Ok);
  return (yield* Schema.decodeUnknownEffect(Schema.Struct({ musicID: Schema.Int }))(result)).musicID;
});

type Result = { score?: number; miss?: number; good?: number; perfect?: number; superPerfect?: number; maxCombo?: number };

/** A flawless run unless told otherwise. */
const finish = (player: TestPlayer, play: number, result: Result = {}) => {
  const { score = 900_000, miss = 0, good = 0, perfect = 0, superPerfect = 100 - miss - good - perfect, maxCombo = 100 - miss } = result;
  return player.call("Game.stageComplete", play, score, miss, good, perfect, superPerfect, maxCombo, 0, false, 0, 0, 0, 0, "[]");
};

layer(TestApp)("Songs", (it) => {
  it.effect("takes a headphone to play, and pays rhythm points for finishing", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      yield* giveHeadphones(player.id, 30);
      const play = yield* start(player);
      assert.strictEqual((yield* balance(player.id)).headphoneFree, 29);

      yield* TestClock.adjust("60 seconds");
      assert.strictEqual((yield* finish(player, play)).code, GameCode.Ok);
      // 900,000 / 15,000 + 165 + 2 * 18
      assert.strictEqual((yield* balance(player.id)).rhythmPointFree, 10_261);
    }),
  );

  it.effect("refuses results that the song does not allow", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      yield* giveHeadphones(player.id, 30);
      const tooFast = yield* start(player);
      yield* TestClock.adjust("20 seconds");
      assert.strictEqual((yield* finish(player, tooFast)).code, GameCode.Generic);

      const play = yield* start(player);
      yield* TestClock.adjust("60 seconds");
      assert.strictEqual((yield* finish(player, play, { superPerfect: 999 })).code, GameCode.Generic);
      assert.strictEqual((yield* finish(player, play, { miss: 10, maxCombo: 100 })).code, GameCode.Generic);
      assert.strictEqual((yield* finish(player, play, { score: -1 })).code, GameCode.Generic);
      assert.strictEqual((yield* balance(player.id)).rhythmPointFree, 10_000);

      // A refused result does not use up the play, so the real one still counts
      assert.strictEqual((yield* finish(player, play)).code, GameCode.Ok);
    }),
  );

  it.effect("pays for a play once, and only to the player who started it", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      const thief = yield* newPlayer("Thief");
      yield* giveHeadphones(player.id, 30);
      const play = yield* start(player);
      yield* TestClock.adjust("60 seconds");
      assert.strictEqual((yield* finish(thief, play)).code, GameCode.Generic);

      const codes = yield* Effect.all(Array.from({ length: 8 }, () => finish(player, play)), { concurrency: "unbounded" });
      assert.strictEqual(codes.filter(({ code }) => code === GameCode.Ok).length, 1);
      assert.strictEqual((yield* balance(player.id)).rhythmPointFree, 10_261);
    }),
  );

  it.effect("never spends more headphones than the player has, even in parallel", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      const { db } = yield* Database;
      yield* db.update(players).set({ headphoneFree: 3, headphoneChargedAt: new Date(0) }).where(eq(players.id, player.id));
      const starts = Array.from({ length: 10 }, () => player.call("Game.stageStart", SONG, EASY, 0, false));
      const codes = yield* Effect.all(starts, { concurrency: "unbounded" });
      assert.strictEqual(codes.filter(({ code }) => code === GameCode.Ok).length, 3);
      assert.strictEqual((yield* balance(player.id)).headphoneFree, 0);
    }),
  );

  it.effect("keeps the best stars and score, and explains every balance in the ledger", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      yield* giveHeadphones(player.id, 30);
      for (const result of [{ miss: 3, score: 500 }, { score: 900 }, { miss: 50, score: 100 }]) {
        const play = yield* start(player);
        yield* TestClock.adjust("60 seconds");
        assert.strictEqual((yield* finish(player, play, result)).code, GameCode.Ok);
      }
      const { result } = yield* player.call("Game.getStageStatus");
      const { musicList } = yield* Schema.decodeUnknownEffect(
        Schema.Struct({ musicList: Schema.Array(Schema.Struct({ highscore: Schema.Int, easyScoreGrade: Schema.Int })) }),
      )(result);
      assert.deepStrictEqual(musicList, [{ highscore: 900, easyScoreGrade: 2 }]);

      const { db } = yield* Database;
      const entries = yield* db.select().from(ledger).where(eq(ledger.playerId, player.id));
      const earned = entries.filter((entry) => entry.currency === "rhythm_point").reduce((sum, entry) => sum + entry.freeChange, 0);
      assert.strictEqual(earned, (yield* balance(player.id)).rhythmPointFree);
    }),
  );
});
