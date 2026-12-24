import { assert, layer } from "@effect/vitest";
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

const Rank = Schema.Struct({
  leagueClass: Schema.Int,
  endAt: Schema.Finite,
  lastWeekAverage: Schema.Array(Schema.Finite),
  ranking: Schema.Array(
    Schema.Struct({
      objectID: Schema.Int,
      nickname: Schema.String,
      score1: Schema.Int,
      music1ID: Schema.Int,
      music2ID: Schema.Int,
    }),
  ),
});
const rankOf = (player: TestPlayer) => resultOf(player.call("LeagueWeekly.getRank"), Rank);

const Reward = Schema.Struct({
  leagueClass: Schema.Int,
  updateClass: Schema.Int,
  reward: RewardList,
});

layer(TestApp)("Weekly league", (it) => {
  it.effect("ranks players, and keeps an ended league until its reward is claimed", () =>
    Effect.gen(function* () {
      const [first, second, idle] = [
        yield* newPlayer("Yves"),
        yield* newPlayer("Chuu"),
        yield* newPlayer("GoWon"),
      ];
      const players = [first, second, idle];
      yield* Effect.forEach(players, rankOf);
      yield* playSong(second, { score: 500_000 });
      yield* playSong(first, { score: 900_000 });
      const rank = yield* rankOf(idle);
      assert.deepStrictEqual(
        rank.ranking.map(({ nickname, score1 }) => [nickname, score1]),
        [
          ["Yves", 900_000],
          ["Chuu", 500_000],
          ["GoWon", 0],
        ],
      );
      // The league screen crashes on 0, which is not a song
      assert.deepInclude(rank.ranking[0], { music1ID: 1, music2ID: -1 });
      assert.strictEqual(
        yield* codeOf(first.call("LeagueWeekly.getReward")),
        GameCode.LeagueNotOver,
      );

      // Monday, the 5th of January 1970, a little after two in the morning in Korea
      yield* TestClock.setTime(Date.parse("1970-01-04T17:05:00Z"));
      yield* playSong(second, { score: 990_000 });
      const frozen = yield* rankOf(second);
      assert.strictEqual(frozen.endAt, Date.parse("1970-01-04T17:00:00Z"));
      assert.strictEqual(frozen.ranking[0]?.nickname, "Yves");

      const claims = Array.from({ length: 4 }, () => first.call("LeagueWeekly.getReward"));
      const replies = yield* Effect.all(claims, { concurrency: "unbounded" });
      const [paid, ...rest] = replies.filter(({ code }) => code === GameCode.Ok);
      assert.strictEqual(rest.length, 0);
      const { reward, updateClass } = yield* Schema.decodeUnknownEffect(Reward)(paid?.result);
      assert.strictEqual(updateClass, 1);
      assert.deepInclude(reward[0], { item: 9, quantity: 10 });
      assert.strictEqual((yield* getPlayer(first.id)).diamonds, 310);

      assert.strictEqual(
        yield* codeOf(idle.call("LeagueWeekly.getReward")),
        GameCode.NoLeagueReward,
      );
      const next = yield* rankOf(first);
      assert.strictEqual(next.leagueClass, 1);
      assert.strictEqual(next.endAt, Date.parse("1970-01-11T17:00:00Z"));
      assert.deepStrictEqual(next.lastWeekAverage, [700_000, 0, 0]);

      // The song played after the end counts for the new week
      yield* second.call("LeagueWeekly.getReward");
      assert.strictEqual((yield* rankOf(second)).ranking[0]?.score1, 990_000);
      assert.strictEqual((yield* rankOf(idle)).leagueClass, 0);
    }),
  );

  it.effect("moves players without a score down, and pays a bonus in higher classes", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(0);
      const player = yield* newPlayer("Olivia");
      yield* setPlayer(player.id, { leagueClass: 1 });
      yield* rankOf(player);
      const { reward } = yield* Schema.decodeUnknownEffect(Schema.Struct({ reward: RewardList }))(
        (yield* playSong(player)).result,
      );
      assert.deepStrictEqual(
        reward.map(({ tag, quantity }) => [tag, quantity]),
        [
          ["clearReward", 261],
          ["leagueBonus", 26],
        ],
      );
      const idle = yield* newPlayer("Idle");
      yield* setPlayer(idle.id, { leagueClass: 1 });
      yield* rankOf(idle);
      yield* TestClock.adjust("7 days");
      assert.strictEqual(
        yield* codeOf(idle.call("LeagueWeekly.getReward")),
        GameCode.NoLeagueReward,
      );
      assert.strictEqual((yield* getPlayer(idle.id)).leagueClass, 0);
    }),
  );

  it.effect("puts at most twenty players into a group, even when they arrive together", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(0);
      const players = yield* Effect.forEach(
        Array.from({ length: 25 }, (_, index) => `Player${index}`),
        newPlayer,
      );
      yield* Effect.forEach(players, (player) => setPlayer(player.id, { leagueClass: 2 }));
      const ranks = yield* Effect.forEach(players, rankOf, { concurrency: "unbounded" });
      assert.isTrue(ranks.every(({ ranking }) => ranking.length <= 20));
      const sizes = (yield* Effect.forEach(players, rankOf)).map(({ ranking }) => ranking.length);
      assert.deepStrictEqual(
        [...new Set(sizes)].sort((a, b) => a - b),
        [5, 20],
      );
    }),
  );

  it.effect("shows a player who is in no league yet", () =>
    Effect.gen(function* () {
      const visitor = yield* newPlayer("Visitor");
      const shy = yield* newPlayer("Shy");
      const { leagueInfo } = yield* resultOf(
        visitor.call("Game.getUserInfo", shy.id),
        Schema.Struct({
          leagueInfo: Schema.Struct({
            nickname: Schema.String,
            leagueClass: Schema.Int,
            music1ID: Schema.Int,
            score1: Schema.Int,
          }),
        }),
      );
      assert.deepStrictEqual(leagueInfo, {
        nickname: "Shy",
        leagueClass: 0,
        music1ID: -1,
        score1: 0,
      });
    }),
  );
});
