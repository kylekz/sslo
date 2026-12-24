import { BunHttpServer } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import type { Song } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { Database } from "@sslo/database/Database";
import { songFiles } from "@sslo/database/schema";
import { Effect, Layer, Schema } from "effect";
import { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";
import { GameCode } from "../src/game/GameError.ts";
import { App } from "../src/http/App.ts";
import { GODDESS, ORIGINAL_CATALOG, publish } from "./originalCatalog.ts";
import { codeOf, newPlayer, playSong, resultOf, TestApp, type TestPlayer } from "./TestApp.ts";

/** The first song of the original game, and those from the panel. */
const withSongs = (...songs: ReadonlyArray<Song>) =>
  publish(ORIGINAL_CONTENT, { ...ORIGINAL_CATALOG, songs: [...ORIGINAL_CATALOG.songs, ...songs] });

const EASY = 0;

const begin = (player: Pick<TestPlayer, "call">) =>
  player.call("Game.stageStart", GODDESS.code, EASY, 0, false);

/** Plays Goddess without a mistake, on a chart with this many notes. */
const play = Effect.fnUntraced(function* (player: Pick<TestPlayer, "call">, notes: number) {
  const { musicID } = yield* resultOf(begin(player), Schema.Struct({ musicID: Schema.Int }));
  yield* TestClock.adjust("60 seconds");
  const rest = [notes, 0, false, 0, 0, 0, 0, "[]"];
  return yield* player.call("Game.stageComplete", musicID, 500_000, 0, 0, 0, notes, ...rest);
});

const starsOf = (player: Pick<TestPlayer, "call">) =>
  Effect.map(
    resultOf(
      player.call("Game.getStageStatus"),
      Schema.Struct({
        musicList: Schema.Array(
          Schema.Struct({ musicID: Schema.Int, easyScoreGrade: Schema.NullOr(Schema.Int) }),
        ),
      }),
    ),
    ({ musicList }) =>
      musicList.find(({ musicID }) => musicID === GODDESS.code)?.easyScoreGrade ?? null,
  );

layer(TestApp)("New songs", (it) => {
  it.effect("can be played once the player's game knows them", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      const player = yield* newPlayer("HeeJin");
      yield* TestClock.adjust("1 minute");
      yield* withSongs(GODDESS);
      assert.strictEqual(yield* codeOf(begin(player)), GameCode.Generic);

      yield* TestClock.adjust("1 minute");
      const again = yield* player.relogin;
      assert.strictEqual((yield* play(again, 10)).code, GameCode.Ok);
      // All three stars on easy
      assert.strictEqual(yield* starsOf(again), 2);
    }),
  );

  it.effect("count the notes of the chart that the player has, also after a correction", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      yield* withSongs(GODDESS);
      const player = yield* newPlayer("HaSeul");
      yield* TestClock.adjust("1 minute");
      yield* withSongs({ ...GODDESS, details: { ...GODDESS.details, easyNotes: 8 } });
      yield* play(player, 10);
      assert.strictEqual(yield* starsOf(player), 2);

      yield* TestClock.adjust("1 minute");
      const other = yield* newPlayer("KimLip");
      // More notes than the corrected chart has
      yield* play(other, 10);
      assert.strictEqual(yield* starsOf(other), null);
    }),
  );

  it.effect("are left out of the league for players whose game does not know them", () =>
    Effect.gen(function* () {
      const Rank = Schema.Struct({
        ranking: Schema.Array(Schema.Struct({ score1: Schema.Int, music1ID: Schema.Int })),
      });
      const bestSong = (player: Pick<TestPlayer, "call">) =>
        Effect.map(
          resultOf(player.call("LeagueWeekly.getRank"), Rank),
          ({ ranking }) => ranking[0],
        );
      yield* TestClock.adjust("1 hour");
      yield* withSongs();
      const early = yield* newPlayer("JinSoul");
      yield* bestSong(early);
      yield* TestClock.adjust("1 minute");
      yield* withSongs(GODDESS);
      const late = yield* newPlayer("Choerry");
      yield* bestSong(late);
      yield* play(late, 10);
      assert.deepStrictEqual(yield* bestSong(late), { score1: 500_000, music1ID: GODDESS.code });
      assert.deepStrictEqual(yield* bestSong(early), { score1: 500_000, music1ID: -1 });
    }),
  );

  it.effect(
    "can only be the song of the day from the next day on, and then others do not count",
    () =>
      Effect.gen(function* () {
        const Missions = Schema.Array(
          Schema.Struct({
            code: Schema.Int,
            progress: Schema.Int,
            conditionScript: Schema.NullOr(Schema.Record(Schema.String, Schema.Int)),
          }),
        );
        const songOfToday = (player: Pick<TestPlayer, "call">) =>
          Effect.map(resultOf(player.call("Mission.getMissionList"), Missions), (missions) => {
            const mission = missions.find(({ code }) => code === 2);
            return { song: mission?.conditionScript?.music, progress: mission?.progress };
          });
        // Two o'clock in the morning in Korea, when missions change. The day has an odd number, so it picks the second song
        const morning = Date.UTC(1970, 0, 9, 17);
        yield* TestClock.setTime(morning - 60_000);
        yield* withSongs();
        yield* TestClock.setTime(morning + 60_000);
        yield* withSongs(GODDESS);
        const player = yield* newPlayer("YeoJin");
        yield* playSong(player);
        assert.deepStrictEqual(yield* songOfToday(player), { song: 1, progress: 1 });
        yield* TestClock.setTime(morning + 2 * 24 * 60 * 60 * 1_000);
        const later = yield* player.relogin;
        yield* playSong(later);
        assert.deepStrictEqual(yield* songOfToday(later), { song: GODDESS.code, progress: 0 });
      }),
  );
});

const HttpTest = App.pipe(Layer.provideMerge(TestApp), Layer.provideMerge(BunHttpServer.layerTest));

layer(HttpTest)("Files of new songs", (it) => {
  it.effect("are served as they were uploaded", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const name = `${"a".repeat(64)}.seq`;
      yield* db.insert(songFiles).values({ name, content: Buffer.from([1, 2, 3]) });
      const response = yield* HttpClient.get(`/cdn/custom/${name}?v=1`);
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(
        new Uint8Array(yield* response.arrayBuffer),
        new Uint8Array([1, 2, 3]),
      );
      assert.strictEqual((yield* HttpClient.get(`/cdn/custom/${"b".repeat(64)}.ogg`)).status, 404);
    }),
  );
});
