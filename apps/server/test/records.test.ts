import { assert, layer } from "@effect/vitest";
import { startOfDay } from "@sslo/content/koreanDays";
import { Database } from "@sslo/database/Database";
import { monthlyScores, players, recordRewards, songStars } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { DateTime, Effect, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import { CurrentPlayer } from "../src/game/CurrentPlayer.ts";
import { GameCode } from "../src/game/GameError.ts";
import { Players } from "../src/players/Players.ts";
import { RecordRewards } from "../src/songs/RecordRewards.ts";
import {
  codeOf,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const SECOND = 1_000;
const korea = (day: string, hours = 0) => startOfDay(day) + hours * 60 * 60 * SECOND;

/** Stores scores as finished songs leave them behind: the song, the points, and the day in Korea. */
const giveScores = Effect.fnUntraced(function* (
  { id }: TestPlayer,
  scores: ReadonlyArray<readonly [song: number, score: number, day: string]>,
) {
  const { db } = yield* Database;
  for (const [songCode, score, day] of scores) {
    const result = {
      playerId: id,
      songCode,
      difficulty: 2,
      stars: 3,
      updatedAt: new Date(korea(day, 12)),
    } as const;
    const month = Number(day.slice(0, 7).replace("-", ""));
    yield* db.insert(monthlyScores).values({ ...result, score, month, deck: [] });
    yield* db
      .insert(songStars)
      .values({ ...result, isAllPerfect: false })
      .onConflictDoNothing();
  }
}, Effect.orDie);

const Messages = Schema.Array(
  Schema.Struct({
    objectID: Schema.Int,
    provideItem: Schema.Int,
    quantity: Schema.Int,
    subject: Schema.String,
    description: Schema.String,
  }),
);
const openMailbox = (player: TestPlayer) =>
  Effect.map(resultOf(player.call("PostBox.getMessageList"), Messages), (all) => all.toReversed());
/** The numbers of the rewards and how many there are, the oldest first. */
const mailOf = (player: TestPlayer) =>
  Effect.map(openMailbox(player), (messages) =>
    messages.map(({ provideItem, quantity }) => [provideItem, quantity]),
  );

const PACK = 0;
const DIAMONDS = 9;
const POINTS = 10;

const Standing = Schema.Struct({
  rank: Schema.Int,
  achievementCount: Schema.Int,
  myRecordList: Schema.Array(
    Schema.Struct({ musicID: Schema.Int, highscore: Schema.Int, yearMonth: Schema.String }),
  ),
});
const standingOf = (player: TestPlayer, song: number, season: number) =>
  resultOf(player.call("Game.getMyWorldRecords", song, season), Standing);

const Status = Schema.Struct({
  musicList: Schema.Array(
    Schema.Struct({
      musicID: Schema.Int,
      highscore: Schema.Int,
      worldRecordHighscore: Schema.Int,
      worldrecordUpdatedAt: Schema.NullOr(Schema.Int),
      seasonCode: Schema.Int,
    }),
  ),
});

/** Has a queue of its own for the calls of a player, so only the database keeps them apart. */
const OtherServer = Layer.fresh(
  RecordRewards.layer.pipe(Layer.provide(Layer.fresh(Players.layer))),
);

layer(TestApp)("The reward for the songs of a month", (it) => {
  it.effect("comes by mail once the month is over in Korea, for what the player reached", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-04-30", 23));
      const player = yield* newPlayer("HeeJin");
      yield* giveScores(player, [
        [1, 3_000_000, "1971-04-02"],
        [2, 3_400_000, "1971-04-03"],
        [3, 2_999_999, "1971-04-04"],
      ]);
      yield* TestClock.setTime(korea("1971-05-01") - 1);
      assert.deepStrictEqual(yield* mailOf(player), []);

      yield* TestClock.setTime(korea("1971-05-01"));
      const messages = yield* openMailbox(player);
      assert.deepStrictEqual(
        messages.map(({ provideItem, quantity }) => [provideItem, quantity]),
        [
          [PACK, 10],
          [DIAMONDS, 40],
          [POINTS, 2000],
        ],
      );
      for (const { subject, description } of messages) {
        assert.strictEqual(subject, "Monthly record, April 1971");
        assert.strictEqual(description, "You reached 3,000,000 points in 2 songs.");
      }

      // It can be taken like any other message, and never comes back
      const rewards = yield* resultOf(player.call("PostBox.takeAttachmentAll"), RewardList);
      assert.deepStrictEqual(
        rewards.map(({ item }) => item).toSorted((a, b) => a - b),
        [PACK, DIAMONDS, POINTS],
      );
      assert.deepStrictEqual(yield* mailOf(player), []);
    }),
  );

  it.effect(
    "is there for every month of someone who was away, but not for months without one",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(korea("1971-06-20"));
        const player = yield* newPlayer("HyunJin");
        yield* giveScores(player, [
          // Before the first month that has a reward
          [1, 3_200_000, "1971-03-31"],
          [1, 3_200_000, "1971-04-01"],
          [1, 3_200_000, "1971-05-31"],
          // Not over
          [1, 3_200_000, "1971-06-10"],
        ]);
        const messages = yield* openMailbox(player);
        assert.deepStrictEqual(
          messages.filter(({ provideItem }) => provideItem === DIAMONDS).map((row) => row.subject),
          ["Monthly record, April 1971", "Monthly record, May 1971"],
        );
        assert.strictEqual(messages[0]?.description, "You reached 3,000,000 points in 1 song.");
      }),
  );

  it.effect("comes once, however many calls and servers look at the same time", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-05-02"));
      const player = yield* newPlayer("HaSeul");
      yield* giveScores(player, [[1, 3_100_000, "1971-04-20"]]);
      const elsewhere = Effect.gen(function* () {
        yield* (yield* RecordRewards).settle(player.id);
      }).pipe(
        Effect.provide(OtherServer),
        Effect.provideServiceEffect(
          CurrentPlayer,
          Effect.map(DateTime.nowAsDate, (loggedInAt) => ({ id: player.id, loggedInAt })),
        ),
      );
      yield* Effect.all(
        Array.from({ length: 8 }, (_, index) =>
          index % 2 === 0 ? elsewhere : Effect.asVoid(openMailbox(player)),
        ),
        { concurrency: "unbounded" },
      );
      assert.strictEqual((yield* mailOf(player)).length, 3);
      const { db } = yield* Database;
      const paid = yield* db
        .select()
        .from(recordRewards)
        .where(eq(recordRewards.playerId, player.id));
      assert.deepStrictEqual(
        paid.map(({ kind, period }) => [kind, period]),
        [["month", 197_104]],
      );
    }),
  );
});

layer(TestApp)("A season of world records", (it) => {
  it.effect("starts every ranking again, and shows the player's place in it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-06-30", 12));
      const first = yield* newPlayer("ViVi");
      const second = yield* newPlayer("KimLip");
      const without = yield* newPlayer("JinSoul");
      yield* giveScores(first, [
        [1, 4_200_000, "1971-03-01"],
        [1, 3_600_000, "1971-04-10"],
        [1, 3_500_000, "1971-05-10"],
        [2, 3_499_999, "1971-05-11"],
      ]);
      yield* giveScores(second, [
        [1, 3_600_000, "1971-04-11"],
        [3, 3_700_000, "1971-04-11"],
      ]);
      // As many points as the other one, but later
      assert.deepStrictEqual(yield* standingOf(first, 1, 1), {
        rank: 0,
        achievementCount: 1,
        myRecordList: [{ musicID: 1, highscore: 3_600_000, yearMonth: "197104" }],
      });
      assert.deepStrictEqual(yield* standingOf(second, 1, 1), {
        rank: 1,
        achievementCount: 2,
        myRecordList: [{ musicID: 1, highscore: 3_600_000, yearMonth: "197104" }],
      });
      assert.deepStrictEqual(yield* standingOf(without, 1, 1), {
        rank: -1,
        achievementCount: 0,
        myRecordList: [],
      });
      const { musicList } = yield* resultOf(first.call("Game.getStageStatus"), Status);
      assert.deepStrictEqual(
        musicList.toSorted((a, b) => a.musicID - b.musicID),
        [
          {
            musicID: 1,
            highscore: 0,
            worldRecordHighscore: 3_600_000,
            worldrecordUpdatedAt: korea("1971-04-10", 12),
            seasonCode: 1,
          },
          {
            musicID: 2,
            highscore: 0,
            worldRecordHighscore: 3_499_999,
            worldrecordUpdatedAt: korea("1971-05-11", 12),
            seasonCode: 1,
          },
        ],
      );
      // The next one has not begun, so no game can know it
      assert.strictEqual(
        yield* codeOf(first.call("Game.getMyWorldRecords", 1, 2)),
        GameCode.Generic,
      );

      yield* TestClock.setTime(korea("1971-07-01"));
      const next = yield* resultOf(first.call("Game.getStageStatus"), Status);
      for (const { worldRecordHighscore, worldrecordUpdatedAt, seasonCode } of next.musicList)
        assert.deepStrictEqual(
          [worldRecordHighscore, worldrecordUpdatedAt, seasonCode],
          [0, null, 2],
        );
      assert.strictEqual((yield* standingOf(first, 1, 2)).rank, -1);
      assert.strictEqual((yield* standingOf(first, 1, 1)).rank, 0);

      // After the last season the best scores ever count again
      yield* TestClock.setTime(korea("1971-10-01"));
      const later = yield* first.relogin;
      const ever = yield* resultOf(later.call("Game.getStageStatus"), Status);
      const song = ever.musicList.find(({ musicID }) => musicID === 1);
      assert.deepStrictEqual(
        [song?.worldRecordHighscore, song?.worldrecordUpdatedAt, song?.seasonCode],
        [4_200_000, korea("1971-03-01", 12), -1],
      );
    }),
  );

  it.effect("counts songs that players finish in it", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-06-30", 23.9));
      const player = yield* newPlayer("Choerry");
      yield* playSong(player, { score: 700_000 });
      // Started before the end of the season, and finished after it
      yield* TestClock.setTime(korea("1971-07-01") - 30 * SECOND);
      yield* playSong(player, { score: 800_000 });
      assert.strictEqual((yield* standingOf(player, 1, 1)).myRecordList[0]?.highscore, 700_000);
      assert.strictEqual((yield* standingOf(player, 1, 2)).myRecordList[0]?.highscore, 800_000);
    }),
  );

  it.effect("pays diamonds for each song after its end, up to a number of songs", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-06-30", 12));
      const player = yield* newPlayer("Yves");
      const low = yield* newPlayer("YeoJin");
      yield* giveScores(player, [
        [101, 3_500_000, "1971-05-10"],
        [102, 3_600_000, "1971-05-10"],
        [103, 3_600_000, "1971-06-10"],
      ]);
      yield* giveScores(low, [[101, 3_499_999, "1971-06-10"]]);
      const seasonMail = (who: TestPlayer) =>
        Effect.map(openMailbox(who), (messages) =>
          messages
            .filter(({ subject }) => subject.startsWith("World Record"))
            .map(({ quantity, subject, description }) => [quantity, subject, description]),
        );
      assert.deepStrictEqual(yield* seasonMail(player), []);

      yield* TestClock.setTime(korea("1971-07-01"));
      // This season pays for two songs at most
      const message = [
        60,
        "World Record until June 1971",
        "You were one of the best players in 2 songs.",
      ];
      assert.deepStrictEqual(yield* seasonMail(player), [message]);
      assert.deepStrictEqual(yield* seasonMail(player), [message]);
      assert.deepStrictEqual(yield* seasonMail(low), []);
    }),
  );

  it.effect("pays the first hundred, and everyone who is level with the first", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1971-06-30", 12));
      const top = yield* newPlayer("Gowon");
      const last = yield* newPlayer("Hyeju");
      const tooLow = yield* newPlayer("Orbit");
      const { db } = yield* Database;
      const crowd = yield* db
        .insert(players)
        .values(Array.from({ length: 99 }, (_, index) => ({ nickname: `Fan${index}` })))
        .returning({ id: players.id });
      yield* giveScores(top, [[201, 3_900_000, "1971-05-01"]]);
      yield* db.insert(monthlyScores).values(
        crowd.map(({ id }) => ({
          playerId: id,
          songCode: 201,
          month: 197_105,
          score: 3_800_000,
          difficulty: 2 as const,
          stars: 3 as const,
          deck: [],
          updatedAt: new Date(korea("1971-05-02")),
        })),
      );
      yield* giveScores(tooLow, [[201, 3_700_000, "1971-05-03"]]);
      yield* giveScores(last, [[201, 3_900_000, "1971-06-03"]]);
      const summary = (player: TestPlayer) =>
        Effect.map(standingOf(player, 201, 1), ({ rank, achievementCount }) => [
          rank,
          achievementCount,
        ]);
      assert.deepStrictEqual(yield* summary(top), [0, 1]);
      assert.deepStrictEqual(yield* summary(last), [1, 1]);
      assert.deepStrictEqual(yield* summary(tooLow), [101, 0]);

      // Now a hundred others have as many points as the first one, and had them earlier
      yield* db
        .update(monthlyScores)
        .set({ score: 3_900_000 })
        .where(eq(monthlyScores.songCode, 201));
      assert.deepStrictEqual(yield* summary(last), [101, 1]);
    }),
  );
});
