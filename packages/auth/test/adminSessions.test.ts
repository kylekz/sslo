import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { memberships } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { eq } from "drizzle-orm";
import { Effect, Layer } from "effect";
import { Kdf, Password } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { TestClock } from "effect/testing";
import { AdminSessions } from "../src/AdminSessions.ts";
import { AuthLayer } from "../src/layer.ts";

const PASSWORD = "Correct-horse1";

/** Real password hashing would only slow the tests down. */
const FastPasswords = Password.layer({
  algorithm: Kdf.argon2id({ memory: 8, passes: 1, parallelism: 1 }),
});

const TestAuth = AdminSessions.layer.pipe(
  Layer.provideMerge(AuthLayer),
  Layer.provideMerge(
    Layer.mergeAll(
      FastPasswords,
      RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
      Layer.effectDiscard(Database.migrate),
    ),
  ),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

const addMember = Effect.fnUntraced(function* (username: string, isAdmin: boolean) {
  const { db } = yield* Database;
  const passwordHash = yield* (yield* Password.Password).hash(PASSWORD);
  yield* db.insert(memberships).values({ username, passwordHash, isAdmin });
});

const errorOf = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.map(Effect.flip(effect), (error) => error._tag);

layer(TestAuth)("Admin sessions", (it) => {
  it.effect("only lets admins in, and only with the right password", () =>
    Effect.gen(function* () {
      const sessions = yield* AdminSessions;
      yield* addMember("HeeJin01", true);
      yield* addMember("HyunJin1", false);
      assert.strictEqual(yield* errorOf(sessions.signIn("HeeJin01", "wrong")), "WrongCredentials");
      assert.strictEqual(yield* errorOf(sessions.signIn("nobody01", PASSWORD)), "WrongCredentials");
      assert.strictEqual(yield* errorOf(sessions.signIn("HyunJin1", PASSWORD)), "NotAnAdmin");

      const token = yield* sessions.signIn("heejin01", PASSWORD);
      assert.strictEqual((yield* sessions.find(token))?.username, "HeeJin01");
      assert.isUndefined(yield* sessions.find("made-up"));
    }),
  );

  it.effect("ends when the flag is taken away, after signing out, and after twelve hours", () =>
    Effect.gen(function* () {
      const sessions = yield* AdminSessions;
      const { db } = yield* Database;
      yield* addMember("HaSeul01", true);
      const signIn = sessions.signIn("HaSeul01", PASSWORD);
      const setAdmin = (isAdmin: boolean) =>
        db.update(memberships).set({ isAdmin }).where(eq(memberships.username, "HaSeul01"));

      const first = yield* signIn;
      yield* setAdmin(false);
      assert.isUndefined(yield* sessions.find(first));
      yield* setAdmin(true);

      const second = yield* signIn;
      yield* sessions.signOut(second);
      assert.isUndefined(yield* sessions.find(second));

      const third = yield* signIn;
      yield* TestClock.adjust("11 hours");
      assert.isDefined(yield* sessions.find(third));
      yield* TestClock.adjust("1 hour");
      assert.isUndefined(yield* sessions.find(third));
    }),
  );

  it.effect("stops someone who guesses passwords", () =>
    Effect.gen(function* () {
      const sessions = yield* AdminSessions;
      yield* addMember("YeoJin01", true);
      for (let guess = 0; guess < 20; guess++) {
        yield* errorOf(sessions.signIn("YeoJin01", "wrong"));
      }
      assert.strictEqual(yield* errorOf(sessions.signIn("YeoJin01", PASSWORD)), "TooManyAttempts");
    }),
  );
});
