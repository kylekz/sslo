import { BunHttpServer } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { sql } from "drizzle-orm";
import { Context, Effect, Fiber, Layer, Logger, Ref, Schedule, Schema } from "effect";
import { Cipher } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpBody, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { Database } from "../src/db/Database.ts";
import { App } from "../src/http/App.ts";
import { IdentityCode } from "../src/identity/IdentityError.ts";
import { Players } from "../src/players/Players.ts";
import { GAME_KEY, getPlayer, newPlayer, playSong, TestApp } from "./TestApp.ts";

/** Everything the server writes to its log. */
class ServerLog extends Context.Service<ServerLog, Ref.Ref<string>>()("@sslo/server/test/ServerLog") {
  static readonly layer = Layer.effect(ServerLog, Ref.make(""));
}

const CollectLogs = Layer.unwrap(
  Effect.map(ServerLog, (lines) => {
    const collect = Logger.map(Logger.formatJson, (line) => Effect.runSync(Ref.update(lines, (text) => `${text}${line}\n`)));
    return Logger.layer([collect]);
  }),
).pipe(Layer.provideMerge(ServerLog.layer));

const HttpTest = App.pipe(
  Layer.provideMerge(TestApp),
  Layer.provideMerge(BunHttpServer.layerTest),
  Layer.provideMerge(CollectLogs),
);

const Reply = Schema.Struct({ code: Schema.Int, result: Schema.Unknown });
const readReply = HttpClientResponse.schemaBodyJson(Reply);

const encoder = new TextEncoder();

/** Encrypts a request the way the game does. */
const encrypt = Effect.fnUntraced(function* (text: string, iv: string) {
  const cipher = yield* Cipher.Cipher;
  const key = yield* Cipher.key(Cipher.aes256Cbc, encoder.encode(GAME_KEY));
  return Base64.encode(yield* cipher.encrypt(key, encoder.encode(text), { iv: encoder.encode(iv) }));
});

const post = (path: string, body: object) => HttpClient.post(path, { body: HttpBody.jsonUnsafe(body) });

layer(HttpTest)("HTTP", (it) => {
  it.effect("understands the game's encrypted requests", () =>
    Effect.gen(function* () {
      const iv = "abcdefghijklmnop";
      const body = yield* encrypt(JSON.stringify({ class: "Platform", method: "getRegion", params: [] }), iv);
      const request = HttpClientRequest.post("/api").pipe(
        HttpClientRequest.setHeader("X-SuperStar-AES-IV", iv),
        HttpClientRequest.bodyText(body),
      );
      const { code, result } = yield* Effect.flatMap(HttpClient.execute(request), readReply);
      assert.strictEqual(code, 1000);
      assert.deepStrictEqual(result, { region: "KR", isStreaming: false });
    }),
  );

  it.effect("turns away requests it cannot read", () =>
    Effect.gen(function* () {
      const bodies = ["{", "[]", JSON.stringify({ class: "Platform" }), "\u0000"];
      const statuses = yield* Effect.forEach(bodies, (body) =>
        Effect.map(HttpClient.post("/api", { body: HttpBody.text(body) }), (response) => response.status),
      );
      assert.deepStrictEqual(statuses, [400, 400, 400, 400]);
    }),
  );

  it.effect("ranks the players of a song", () =>
    Effect.gen(function* () {
      yield* playSong(yield* newPlayer("HeeJin"), 500_000);
      yield* playSong(yield* newPlayer("HyunJin"), 900_000);
      const Ranking = Schema.Array(Schema.Struct({ nickname: Schema.String, highscore: Schema.Int, cards: Schema.Array(Schema.Unknown) }));
      const ranking = yield* Effect.flatMap(
        HttpClient.get("/ranking/-1/1/latest_first.json?t=1"),
        HttpClientResponse.schemaBodyJson(Ranking),
      );
      assert.deepStrictEqual(ranking.map(({ nickname, highscore, cards }) => [nickname, highscore, cards.length]), [
        ["HyunJin", 900_000, 11],
        ["HeeJin", 500_000, 11],
      ]);
      for (const path of ["/ranking/-1/999/latest_first.json", "/ranking/6/1/latest_first.json", "/ranking/-1/x/latest_first.json"]) {
        assert.strictEqual((yield* HttpClient.get(path)).status, 404, path);
      }
    }),
  );

  it.effect("charges nothing when the player's connection drops during a purchase", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("ViVi");
      const { transaction, db } = yield* Database;
      // Postgres shows a transaction the same activity every time unless it is told to look again
      const isWaiting = Effect.map(
        Effect.andThen(db.execute(sql`select pg_stat_clear_snapshot()`), db.execute(sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`)),
        ({ rows }) => rows.length > 0,
      );
      // Holding the player's row keeps the purchase waiting until its connection is gone
      yield* transaction(
        Effect.gen(function* () {
          yield* (yield* Players).lock(player.id);
          const buy = post("/api", { class: "Store", method: "buyCardPack", params: [player.id, player.token, 5] });
          const request = yield* Effect.forkChild(buy);
          yield* isWaiting.pipe(Effect.repeat({ until: (waiting) => waiting, schedule: Schedule.spaced("10 millis") }));
          yield* Fiber.interrupt(request);
          yield* isWaiting.pipe(Effect.repeat({ until: (waiting) => !waiting, schedule: Schedule.spaced("10 millis") }));
        }),
      );
      const { rhythmPoints } = yield* getPlayer(player.id);
      assert.strictEqual(rhythmPoints, 10_000);
    }).pipe(Effect.timeout("4 seconds"), TestClock.withLive),
  );

  it.effect("keeps passwords and tokens out of the logs", () =>
    Effect.gen(function* () {
      const secret = "Sekrit-pass1";
      yield* post("/id____/account", { id: "HaSeul01", pass: secret });
      yield* post("/id____/token", { id: "HaSeul01", pass: secret });
      const response = yield* HttpClient.get("/id____/user?access_token=Sekrit-token");
      const { code } = yield* HttpClientResponse.schemaBodyJson(Schema.Struct({ code: Schema.Int }))(response);
      assert.strictEqual(code, IdentityCode.AccessTokenExpired);

      const lines = yield* Ref.get(yield* ServerLog);
      assert.include(lines, "/id/user");
      assert.notInclude(lines, "Sekrit");
    }),
  );

  it.effect("slows down someone who guesses passwords", () =>
    Effect.gen(function* () {
      const guess = Effect.map(post("/id/token", { id: "nobody01", pass: "wrong" }), (response) => response.status);
      const statuses = yield* Effect.all(Array.from({ length: 70 }, () => guess), { concurrency: 10 });
      assert.isTrue(statuses.includes(429));
    }),
  );
});
