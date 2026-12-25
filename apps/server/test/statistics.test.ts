import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { monthlyScores, plays } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { newPlayer, playSong, resultOf, TestApp, type TestPlayer } from "./TestApp.ts";

const Rows = Schema.Array(
  Schema.Struct({
    type: Schema.Int,
    target: Schema.String,
    value: Schema.Int,
    endAt: Schema.Int,
  }),
);

/** The numbers the game shows: the song of the week with its plays, and the four counts of the month. */
const statisticsOf = Effect.fnUntraced(function* (viewer: TestPlayer, id = viewer.id) {
  const rows = yield* resultOf(viewer.call("Account.getStatistics", id), Rows);
  const value = (type: number) => rows.find((row) => row.type === type)?.value;
  const song = rows.find((row) => row.type === 1);
  return {
    mostPlayed: song && `song ${song.target}, ${song.value} times`,
    flawlessSongs: value(3),
    plays: value(4),
    recordSongs: value(5),
    daysAttended: value(6),
  };
});

const korea = (time: string) => new Date(`${time}+09:00`);

layer(TestApp)("Statistics", (it) => {
  it.effect("are zero for someone who has not played", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* statisticsOf(yield* newPlayer("HeeJin")), {
        mostPlayed: undefined,
        flawlessSongs: 0,
        plays: 0,
        recordSongs: 0,
        daysAttended: 0,
      });
    }),
  );

  it.effect("start again with the week on Monday at two and with the month at midnight", () =>
    Effect.gen(function* () {
      // A Saturday, on the last day of the month
      yield* TestClock.setTime(korea("1970-01-31T20:00:00").getTime());
      const player = yield* newPlayer("HyunJin");
      const visitor = yield* newPlayer("Visitor");
      yield* player.call("Attendance.checkAttendance");
      yield* playSong(player);
      yield* playSong(player);
      // Easy is flawless with these judgements, and normal has more notes
      yield* playSong(player, { difficulty: 1, score: 100_000 });
      const january = {
        mostPlayed: "song 1, 3 times",
        flawlessSongs: 1,
        plays: 3,
        recordSongs: 0,
        daysAttended: 1,
      };
      assert.deepStrictEqual(yield* statisticsOf(player), january);
      assert.deepStrictEqual(yield* statisticsOf(visitor, player.id), january);
      const rows = yield* resultOf(player.call("Account.getStatistics", player.id), Rows);
      assert.deepStrictEqual(
        rows.map(({ endAt }) => endAt),
        ["1970-02-02T02:00:00", ...Array.from({ length: 4 }, () => "1970-02-01T00:00:00")].map(
          (time) => korea(time).getTime(),
        ),
      );

      yield* TestClock.setTime(korea("1970-02-01T12:00:00").getTime());
      yield* playSong(player, { difficulty: 1, score: 100_000 });
      assert.deepStrictEqual(yield* statisticsOf(player), {
        mostPlayed: "song 1, 4 times",
        flawlessSongs: 0,
        plays: 1,
        recordSongs: 0,
        daysAttended: 0,
      });

      yield* TestClock.setTime(korea("1970-02-02T02:00:00").getTime());
      assert.deepStrictEqual(yield* statisticsOf(player), {
        mostPlayed: undefined,
        flawlessSongs: 0,
        plays: 1,
        recordSongs: 0,
        daysAttended: 0,
      });
    }),
  );

  it.effect("leave out rehearsals, songs that were not finished and results nobody believed", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1970-01-10T12:00:00").getTime());
      const player = yield* newPlayer("HaSeul");
      const play = {
        playerId: player.id,
        songCode: 1,
        groupCode: 1001,
        difficulty: 0,
        isRehearsal: false,
        deck: [],
        startedAt: korea("1970-01-10T11:00:00"),
        completedAt: korea("1970-01-10T11:05:00"),
        score: 900_000,
        superPerfect: 100,
      } as const;
      const { db } = yield* Database;
      yield* db.insert(plays).values([
        { ...play, isRehearsal: true },
        { ...play, completedAt: null },
        { ...play, rejection: "too fast" },
        // The one finished last wins between songs with as many plays
        { ...play, songCode: 2 },
        { ...play, songCode: 3, completedAt: korea("1970-01-10T11:30:00") },
      ]);
      const { mostPlayed, plays: count, flawlessSongs } = yield* statisticsOf(player);
      assert.deepStrictEqual([mostPlayed, count, flawlessSongs], ["song 3, 1 times", 2, 0]);
    }),
  );

  it.effect("count songs from 3,000,000 points on, in this month", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(korea("1970-03-10T12:00:00").getTime());
      const player = yield* newPlayer("YeoJin");
      const record = {
        playerId: player.id,
        month: 197_003,
        difficulty: 2,
        stars: 3,
        deck: [],
        updatedAt: korea("1970-03-10T11:00:00"),
      } as const;
      const { db } = yield* Database;
      yield* db.insert(monthlyScores).values([
        { ...record, songCode: 1, score: 2_999_999 },
        { ...record, songCode: 2, score: 3_000_000 },
        { ...record, songCode: 3, score: 4_000_000 },
        { ...record, songCode: 4, score: 4_000_000, month: 197_002 },
      ]);
      assert.strictEqual((yield* statisticsOf(player)).recordSongs, 2);
    }),
  );
});
