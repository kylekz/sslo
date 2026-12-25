import { BunHttpServer } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { networkOf } from "@sslo/auth/CallerNetwork";
import { Database } from "@sslo/database/Database";
import { monthlyScores, players } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Fiber, Layer, Logger, Ref, Schedule, Schema } from "effect";
import { Cipher } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { HttpBody, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { App } from "../src/http/App.ts";
import { IdentityCode } from "../src/identity/IdentityError.ts";
import type { JsonObject } from "../src/json.ts";
import { GAME_KEY, getPlayer, newPlayer, Outbox, playSong, TestApp } from "./TestApp.ts";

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
      yield* playSong(yield* newPlayer("HeeJin"), { score: 500_000 });
      yield* playSong(yield* newPlayer("HyunJin"), { score: 900_000 });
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
        // Any answer would make the window "World Record" load forever
        "/ranking/-1/1/latest.json",
        "/ranking/-1/999/latest_first.json",
        // Has not begun
        "/ranking/1/1/latest.json",
        "/ranking/6/1/latest_first.json",
        "/ranking/-1/x/latest_first.json",
        "/ranking/-1/1/other.json",
      ]) {
        assert.strictEqual((yield* HttpClient.get(path)).status, 404, path);
      }
    }),
  );

  it.effect("lists the best players of each season, also when it is over", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyeJu");
      const { db } = yield* Database;
      const result = { playerId: player.id, songCode: 1, difficulty: 2, stars: 3 } as const;
      const known = { cardId: 1, cardCode: 1001, grade: 0, level: 1, score: 10 };
      yield* db.insert(monthlyScores).values([
        {
          ...result,
          month: 197_106,
          score: 3_600_000,
          // The game of somebody else can lack a card that just came out, and would stop at it
          deck: [known, { ...known, cardCode: 99_999 }],
          updatedAt: new Date("1971-06-10T12:00:00+09:00"),
        },
        {
          ...result,
          month: 197_107,
          score: 100,
          deck: [],
          updatedAt: new Date("1971-07-10T12:00:00+09:00"),
        },
      ]);
      const rankingIn = (season: number, file: string) =>
        Effect.flatMap(
          HttpClient.get(`/ranking/${season}/1/${file}?t=1`),
          HttpClientResponse.schemaBodyJson(
            Schema.Array(
              Schema.Struct({
                nickname: Schema.String,
                highscore: Schema.Int,
                cards: Schema.Array(Schema.Struct({ c: Schema.Int })),
              }),
            ),
          ),
        );
      const inJune = [{ nickname: "HyeJu", highscore: 3_600_000, cards: [{ c: 1001 }] }];
      yield* TestClock.setTime(new Date("1971-07-20T12:00:00+09:00").getTime());
      for (const file of ["latest.json", "latest_first.json"]) {
        assert.deepStrictEqual(yield* rankingIn(1, file), inJune);
        assert.deepStrictEqual(yield* rankingIn(2, file), [
          { nickname: "HyeJu", highscore: 100, cards: [] },
        ]);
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

  it.effect("signs someone up step by step, and helps them when they forgot their ID", () =>
    Effect.gen(function* () {
      const Answer = Schema.Struct({
        code: Schema.Int,
        message: Schema.String,
        data: Schema.Record(Schema.String, Schema.Json),
      });
      type Answer = typeof Answer.Type;
      const read = HttpClientResponse.schemaBodyJson(Answer);
      const send = (path: string, body: JsonObject) =>
        Effect.flatMap(post(`/id${path}`, body), read);
      const get = (path: string) => Effect.flatMap(HttpClient.get(`/id${path}`), read);
      const ok = (data: Answer["data"] = {}): Answer => ({
        code: IdentityCode.Ok,
        message: "",
        data,
      });
      const refused = (name: keyof typeof IdentityCode): Answer => ({
        code: IdentityCode[name],
        message: "",
        data: {},
      });
      const account = { id: "GoWon001", pass: "Correct-horse1" };
      const email = "gowon@example.com";
      const fields = {
        id: "",
        user_id: account.id,
        email: "",
        birth_year: "",
        gender: 0,
        mailing: false,
        is_linked: false,
        enable_reward: 0,
      };
      /** The number of a member depends on the tests before. */
      const withoutNumber = ({ data, ...answer }: Answer): Answer => ({
        ...answer,
        data: { ...data, id: "" },
      });
      const state = Effect.map(send("/account/state", account), withoutNumber);

      assert.deepStrictEqual(
        yield* send("/account", { ...account, id: "go" }),
        refused("InvalidUsername"),
      );
      assert.deepStrictEqual(
        yield* send("/account", { ...account, pass: "short" }),
        refused("InvalidPassword"),
      );
      assert.deepStrictEqual(yield* send("/account", account), ok());
      assert.deepStrictEqual(yield* send("/account", account), refused("UsernameTaken"));
      assert.deepStrictEqual(yield* state, ok({ ...fields, step: 0 }));

      assert.deepStrictEqual(yield* send("/account/info", { ...account, email }), ok());
      assert.deepStrictEqual(yield* state, ok({ ...fields, email, step: 1 }));
      assert.deepStrictEqual(yield* send("/token", account), refused("EmailNotVerified"));
      assert.deepStrictEqual(yield* send("/account/verify/refresh", account), ok());
      const code = /\d{6}/.exec((yield* Outbox.last).text)?.[0] ?? "";
      assert.deepStrictEqual(yield* send("/account/verify", { email, code }), ok());
      assert.deepStrictEqual(yield* state, ok({ ...fields, email, step: 2 }));

      const Tokens = Schema.Struct({
        access_token: Schema.String,
        token_type: Schema.Literal("bearer"),
        expires_in: Schema.Int,
        refresh_token: Schema.String,
      });
      const tokens = (body: JsonObject) =>
        Effect.flatMap(send("/token", body), ({ data }) =>
          Schema.decodeUnknownEffect(Tokens)(data),
        );
      const first = yield* tokens(account);
      const { access_token } = yield* tokens({ refresh_token: first.refresh_token });
      assert.notStrictEqual(access_token, first.access_token);
      assert.deepStrictEqual(
        withoutNumber(yield* get(`/user?access_token=${access_token}`)),
        ok({ ...fields, email }),
      );
      // The newsletter switch, which has to look as if it worked
      assert.deepStrictEqual(yield* send("/account/info", { access_token, isMailing: true }), ok());

      assert.deepStrictEqual(yield* get(`/find/id?email=${email}`), ok());
      assert.include((yield* Outbox.last).text, account.id);
      assert.deepStrictEqual(yield* get(`/find/pwd?email=${email}`), ok());
      const token = /reset#(\S+)/.exec((yield* Outbox.last).text)?.[1] ?? "";
      const reset = (password: string) =>
        Effect.map(post("/reset", { token, password }), ({ status }) => status);
      assert.strictEqual(yield* reset("short"), 400);
      assert.strictEqual(yield* reset("New-password9"), 204);
      assert.strictEqual(yield* reset("New-password9"), 410);
      assert.deepStrictEqual(yield* send("/token", account), refused("WrongCredentials"));

      const remove = (pass: string) =>
        Effect.map(post("/member/delete", { id: account.id, pass }), ({ status }) => status);
      assert.strictEqual(yield* remove("wrong"), 403);
      assert.strictEqual(yield* remove("New-password9"), 204);
      assert.strictEqual(yield* remove("New-password9"), 403);
    }),
  );

  it.effect("answers what the game and its browser windows open", () =>
    Effect.gen(function* () {
      const get = (path: string) =>
        Effect.gen(function* () {
          const response = yield* HttpClient.get(path);
          return { status: response.status, text: yield* response.text };
        });
      const manifest = yield* get("/version/live/manifest/3.12.4.txt");
      assert.deepInclude(JSON.parse(manifest.text), {
        ActiveVersion_Android: "3.12.4",
        ServerUrl: "http://game.test/api",
        ProbabilityUrl: "http://game.test/odds",
        MaintenanceUrl: "",
      });
      assert.deepStrictEqual(JSON.parse((yield* get("/queue/anything")).text), {
        id: 1,
        wait_milliseconds: 0,
        count: 0,
      });
      assert.deepStrictEqual(yield* get("/health"), { status: 200, text: "ok" });

      const odds = yield* get("/odds");
      for (const part of [
        "Grade S</th><td>4.5%",
        "Prism</th><td>5%",
        "at least one R",
        ">20%<",
        "2 A cards</th><td>40%",
        "4 power-up cards (30%)</th><td>12.5%",
      ])
        assert.include(odds.text, part);
      assert.include((yield* get("/id____/page/games?access_token=x")).text, "Delete your ID");
      assert.include((yield* get("/reset")).text, "Choose a new password");
      // The patched game has these in place of the pages of Dalcomsoft, with padding
      for (const [path, title] of [
        ["/p_/en/sslo/tos", "Terms of use"],
        ["/p_/ko/sslo/terms", "Terms and support"],
        ["/p_/zh-TW/sslo/privacy", "Privacy policy"],
        ["/p_/en/sslo/privacy-policy", "Privacy policy"],
        ["/p____/en/register", "Creating an ID"],
      ] as const)
        assert.include((yield* get(path)).text, `<h1>${title}</h1>`);

      // The largest size of card edges may be missing, other pictures may not
      const name = "a".repeat(64);
      assert.strictEqual((yield* get(`/cdn/custom/${name}_Zoom.png`)).status, 200);
      assert.match((yield* get("/cdn/custom/silence.ogg")).text, /^OggS/);
      for (const path of [
        `/cdn/custom/${name}.png`,
        "/cdn/nothing.png",
        "/cdn/%zz",
        "/cdn/tables/r9/cdd.json.gz",
        "/nope",
      ])
        assert.strictEqual((yield* get(path)).status, 404, path);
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
