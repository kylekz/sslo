import { BunHttpServer } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { networkOf } from "@sslo/auth/CallerNetwork";
import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Fiber, Layer, Logger, Ref, Schedule, Schema } from "effect";
import { Cipher } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpBody, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { App } from "../src/http/App.ts";
import { IdentityCode } from "../src/identity/IdentityError.ts";
import type { JsonObject } from "../src/json.ts";
import { GAME_KEY, getPlayer, newPlayer, playSong, TestApp } from "./TestApp.ts";

/** Everything the server writes to its log. */
class ServerLog extends Context.Service<ServerLog, Ref.Ref<string>>()(
  "@sslo/server/test/ServerLog",
) {
  static readonly layer = Layer.effect(ServerLog, Ref.make(""));
}

const CollectLogs = Layer.unwrap(
  Effect.map(ServerLog, (lines) => {
    const collect = Logger.map(Logger.formatJson, (line) =>
      Effect.runSync(Ref.update(lines, (text) => `${text}${line}\n`)),
    );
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
  return Base64.encode(
    yield* cipher.encrypt(key, encoder.encode(text), { iv: encoder.encode(iv) }),
  );
});

const post = (path: string, body: JsonObject) =>
  HttpClient.post(path, { body: HttpBody.jsonUnsafe(body) });

layer(HttpTest)("HTTP", (it) => {
  it.effect("understands the game's encrypted requests", () =>
    Effect.gen(function* () {
      const iv = "abcdefghijklmnop";
      const body = yield* encrypt(
        JSON.stringify({ class: "Platform", method: "getRegion", params: [] }),
        iv,
      );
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
        Effect.map(
          HttpClient.post("/api", { body: HttpBody.text(body) }),
          (response) => response.status,
        ),
      );
      assert.deepStrictEqual(statuses, [400, 400, 400, 400]);
    }),
  );

  it.effect("ranks the players of a song", () =>
    Effect.gen(function* () {
      yield* playSong(yield* newPlayer("HeeJin"), 500_000);
      yield* playSong(yield* newPlayer("HyunJin"), 900_000);
      const Ranking = Schema.Array(
        Schema.Struct({
          nickname: Schema.String,
          highscore: Schema.Int,
          cards: Schema.Array(Schema.Unknown),
        }),
      );
      const ranking = yield* Effect.flatMap(
        HttpClient.get("/ranking/-1/1/latest_first.json?t=1"),
        HttpClientResponse.schemaBodyJson(Ranking),
      );
      assert.deepStrictEqual(
        ranking.map(({ nickname, highscore, cards }) => [nickname, highscore, cards.length]),
        [
          ["HyunJin", 900_000, 11],
          ["HeeJin", 500_000, 11],
        ],
      );
      for (const path of [
        "/ranking/-1/999/latest_first.json",
        "/ranking/6/1/latest_first.json",
        "/ranking/-1/x/latest_first.json",
      ]) {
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
        Effect.andThen(
          db.execute(sql`select pg_stat_clear_snapshot()`),
          db.execute(
            sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
          ),
        ),
        ({ rows }) => rows.length > 0,
      );
      // Holding the player's row keeps the purchase waiting until its connection is gone
      yield* transaction(
        Effect.gen(function* () {
          yield* db.select().from(players).where(eq(players.id, player.id)).for("update");
          const buy = post("/api", {
            class: "Store",
            method: "buyCardPack",
            params: [player.id, player.token, 5],
          });
          const request = yield* Effect.forkChild(buy);
          yield* isWaiting.pipe(
            Effect.repeat({ until: (waiting) => waiting, schedule: Schedule.spaced("10 millis") }),
          );
          yield* Fiber.interrupt(request);
          yield* isWaiting.pipe(
            Effect.repeat({ until: (waiting) => !waiting, schedule: Schedule.spaced("10 millis") }),
          );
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
      const { code } = yield* HttpClientResponse.schemaBodyJson(
        Schema.Struct({ code: Schema.Int }),
      )(response);
      assert.strictEqual(code, IdentityCode.AccessTokenExpired);

      const lines = yield* Ref.get(yield* ServerLog);
      assert.include(lines, "/id/user");
      assert.notInclude(lines, "Sekrit");
    }),
  );

  it.effect("keeps a player's waiting calls from blocking everyone else", () =>
    Effect.gen(function* () {
      const busy = yield* newPlayer("KimLip");
      const other = yield* newPlayer("JinSoul");
      const { transaction, db } = yield* Database;
      const calls = yield* transaction(
        Effect.gen(function* () {
          yield* db.select().from(players).where(eq(players.id, busy.id)).for("update");
          // More calls than the pool has connections, all waiting for the row that is held here
          const call = post("/api", {
            class: "Mission",
            method: "getMissionList",
            params: [busy.id, busy.token],
          });
          const waiting = yield* Effect.forkChild(
            Effect.all(
              Array.from({ length: 30 }, () => Effect.flatMap(call, readReply)),
              { concurrency: 30 },
            ),
          );
          yield* Effect.sleep("300 millis");
          const read = yield* other
            .call("CardInventory.getCardList")
            .pipe(Effect.timeout("1 second"));
          assert.strictEqual(read.code, 1000);
          return waiting;
        }),
      );
      const codes = (yield* Fiber.join(calls)).map(({ code }) => code);
      assert.strictEqual(codes.filter((code) => code === 1000).length, 20);
      assert.strictEqual(codes.filter((code) => code === -1000).length, 10);
    }).pipe(Effect.timeout("4 seconds"), TestClock.withLive),
  );

  it.effect("limits every route that checks a secret, however its address is written", () =>
    Effect.gen(function* () {
      const isLimited = Effect.fnUntraced(function* (path: string, body: JsonObject) {
        // The account service answers with a code that the game has a message for
        const answer = Effect.flatMap(post(path, body), (response) =>
          response.status === 200
            ? Effect.map(response.text, (text) => text.includes(`${IdentityCode.TooManyRequests}`))
            : Effect.succeed(response.status === 429),
        );
        const refusals = yield* Effect.all(
          Array.from({ length: 70 }, () => answer),
          { concurrency: 10 },
        );
        assert.isTrue(refusals.includes(true), path);
        yield* TestClock.adjust("1 minute");
      });
      const guess = { id: "nobody01", pass: "wrong" };
      for (const path of ["/id/token", "/ID/token", "/%69d/token", "/id____/token"])
        yield* isLimited(path, guess);
      yield* isLimited("/member/delete", guess);
      yield* isLimited("/reset", { token: "made-up", password: "Correct-horse1" });
    }),
  );

  it.effect("refuses email addresses that could reach someone else", () =>
    Effect.gen(function* () {
      const account = { id: "Choerry1", pass: "Correct-horse1" };
      yield* post("/id/account", account);
      for (const email of ["a<b@example.com", "a@example.com,b@example.com", '"a"@example.com']) {
        const { code } = yield* Effect.flatMap(
          post("/id/account/info", { ...account, email }),
          HttpClientResponse.schemaBodyJson(Schema.Struct({ code: Schema.Int })),
        );
        assert.strictEqual(code, IdentityCode.InvalidEmail, email);
      }
    }),
  );

  it("counts a whole IPv6 network as one caller", () => {
    assert.strictEqual(networkOf("2001:db8:1:2:aaaa::1"), networkOf("2001:db8:1:2:bbbb::2"));
    assert.notStrictEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"));
    assert.strictEqual(networkOf("::ffff:203.0.113.7"), "203.0.113.7");
    assert.strictEqual(networkOf("203.0.113.7"), "203.0.113.7");
  });
});
