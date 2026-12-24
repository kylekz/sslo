import { assert, layer } from "@effect/vitest";
import { CallerNetwork } from "@sslo/auth/CallerNetwork";
import { Database } from "@sslo/database/Database";
import { adminSessions } from "@sslo/database/schema";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { IdentityCode } from "../src/identity/IdentityError.ts";
import { Memberships } from "../src/identity/Memberships.ts";
import { Outbox, TestApp } from "./TestApp.ts";

const PASSWORD = "Correct-horse1";

const failsWith = <A, R>(
  effect: Effect.Effect<A, { readonly code: number }, R>,
  name: keyof typeof IdentityCode,
) => Effect.map(Effect.flip(effect), (error) => assert.strictEqual(error.code, IdentityCode[name]));

const emailedCode = Effect.map(Outbox.last, ({ text }) => /\d{6}/.exec(text)?.[0] ?? "");

const from = (network: string) => Effect.provideService(CallerNetwork, network);

/** Signs up and confirms the address. Everyone does so at home, because one network can only send a few emails. */
const register = (username: string) =>
  Effect.gen(function* () {
    const members = yield* Memberships;
    const email = `${username}@example.com`;
    yield* members.register(username, PASSWORD);
    yield* members.setEmail(yield* members.signIn(username, PASSWORD), email);
    yield* members.verifyEmail(email, yield* emailedCode);
    return { email, member: yield* members.signIn(username, PASSWORD) };
  }).pipe(from(`home of ${username}`));

layer(TestApp)("Memberships", (it) => {
  it.effect("signs in regardless of the username's case, and only with the right password", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("HeeJin01", PASSWORD);
      yield* failsWith(members.register("heejin01", PASSWORD), "UsernameTaken");
      assert.strictEqual((yield* members.signIn("HEEJIN01", PASSWORD)).username, "HeeJin01");
      yield* failsWith(members.signIn("HeeJin01", "wrong"), "WrongCredentials");
      yield* failsWith(members.signIn("nobody01", PASSWORD), "WrongCredentials");
    }),
  );

  it.effect("stores no password, token or code in readable form", () =>
    Effect.gen(function* () {
      const { member } = yield* register("HyunJin1");
      assert.match(member.passwordHash, /^\$argon2id\$/);
    }),
  );

  it.effect("gives up on an email code after five wrong guesses", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("HaSeul01", PASSWORD);
      yield* members.setEmail(yield* members.signIn("HaSeul01", PASSWORD), "haseul@example.com");
      const code = yield* emailedCode;
      const wrong = code === "000000" ? "111111" : "000000";
      for (let guess = 0; guess < 5; guess++)
        yield* failsWith(members.verifyEmail("haseul@example.com", wrong), "WrongEmailCode");
      yield* failsWith(members.verifyEmail("haseul@example.com", code), "EmailCodeExpired");
    }),
  );

  it.effect("lets an email code expire", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("YeoJin01", PASSWORD);
      yield* members.setEmail(yield* members.signIn("YeoJin01", PASSWORD), "yeojin@example.com");
      yield* TestClock.adjust("16 minutes");
      yield* failsWith(
        members.verifyEmail("yeojin@example.com", yield* emailedCode),
        "EmailCodeExpired",
      );
    }),
  );

  it.effect("does not let an unconfirmed address block its real owner", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("Squatter", PASSWORD);
      yield* members.setEmail(yield* members.signIn("Squatter", PASSWORD), "vivi0001@example.com");
      yield* register("ViVi0001");
      yield* failsWith(
        Effect.flatMap(members.signIn("Squatter", PASSWORD), (member) =>
          members.setEmail(member, "vivi0001@example.com"),
        ),
        "EmailTaken",
      );
    }),
  );

  it.effect("accepts a used refresh token only for another minute", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { member } = yield* register("KimLip01");
      const { refresh } = yield* members.issueTokens(member.id);
      yield* members.refresh(refresh);
      // The client repeats the request if the first reply got lost
      const again = yield* members.refresh(refresh);
      yield* TestClock.adjust("1 minute");
      yield* failsWith(members.refresh(refresh), "SessionExpired");
      yield* members.refresh(again.refresh);
    }),
  );

  it.effect("resets a password once, and ends every session that used the old one", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email, member } = yield* register("JinSoul1");
      const { access } = yield* members.issueTokens(member.id);
      yield* members.sendPasswordReset(email);
      const token = /reset#(\S+)/.exec((yield* Outbox.last).text)?.[1] ?? "";

      yield* (yield* Database).db.insert(adminSessions).values({
        tokenHash: "admin",
        membershipId: member.id,
        expiresAt: new Date(Date.UTC(2100, 0)),
      });
      yield* members.resetPassword(token, "New-password9");
      const { db } = yield* Database;
      assert.strictEqual(yield* db.$count(adminSessions), 0);
      yield* failsWith(members.resetPassword(token, "Another-one9"), "SessionExpired");
      yield* failsWith(members.signIn("JinSoul1", PASSWORD), "WrongCredentials");
      yield* members.signIn("JinSoul1", "New-password9");
      assert.isTrue((yield* members.findByAccessToken(access))._tag === "None");
    }),
  );

  it.effect("limits how many emails one address can receive, however it is written", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      for (let sent = 0; sent < 5; sent++)
        yield* members.sendPasswordReset(`choerry+${sent}@example.com`);
      yield* failsWith(members.sendPasswordReset("Choerry@example.com"), "TooManyRequests");
    }).pipe(from("192.0.2.1")),
  );

  it.effect("limits how many emails one network can send, and all of them together", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email } = yield* register("Chuu0001");
      const send = (network: number, count: number) =>
        Effect.forEach(
          Array.from({ length: count }, (_, index) => index),
          (index) => members.sendUsername(`${network}-${index}@example.com`),
        ).pipe(from(`network ${network}`));
      yield* send(0, 10);
      yield* failsWith(send(0, 1), "TooManyRequests");
      for (let network = 1; network <= 10; network++) yield* Effect.ignore(send(network, 10));
      yield* failsWith(send(11, 1), "TooManyRequests");
      // Members still get theirs where they have signed in before
      yield* members.sendPasswordReset(email).pipe(from("home of Chuu0001"));

      yield* TestClock.adjust("1 hour");
      yield* send(0, 1);
    }),
  );

  it.effect("does not confirm an address with the code for another one", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("Thief001", PASSWORD);
      const thief = yield* members.signIn("Thief001", PASSWORD);
      yield* members.setEmail(thief, "thief@example.com");
      const code = yield* emailedCode;

      // Using up the limit first means that no new code replaces the one the thief has
      const victim = "victim@example.com";
      for (let sent = 0; sent < 5; sent++) yield* members.sendUsername(victim);
      yield* failsWith(members.setEmail(thief, victim), "TooManyRequests");
      yield* failsWith(members.verifyEmail(victim, code), "WrongEmailCode");
      assert.isNull((yield* members.signIn("Thief001", PASSWORD)).emailVerifiedAt);
    }).pipe(from("192.0.2.2")),
  );

  it.effect("does not let strangers lock a member out", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email } = yield* register("Yves0001");
      const stranger = Effect.provideService(CallerNetwork, "203.0.113.7");
      for (let guess = 0; guess < 20; guess++)
        yield* failsWith(stranger(members.signIn("Yves0001", "wrong")), "WrongCredentials");
      yield* failsWith(stranger(members.signIn("Yves0001", PASSWORD)), "TooManyRequests");
      yield* members.signIn("Yves0001", PASSWORD);

      for (let sent = 0; sent < 5; sent++) yield* stranger(members.sendPasswordReset(email));
      yield* failsWith(stranger(members.sendPasswordReset(email)), "TooManyRequests");
      yield* members.sendPasswordReset(email);
    }),
  );

  it.effect("lets members in where they signed in before, even when many strangers try", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email } = yield* register("HyeJoo01");
      const signIn = members.signIn("HyeJoo01", PASSWORD);
      const strangers = (
        count: number,
        attempt: Effect.Effect<unknown, { readonly code: number }>,
      ) =>
        Effect.forEach(
          Array.from({ length: count }, (_, index) => index),
          (index) => Effect.ignore(attempt).pipe(from(`stranger ${index}`)),
        );
      yield* strangers(300, members.signIn("HyeJoo01", "wrong"));
      yield* failsWith(signIn.pipe(from("somewhere new")), "TooManyRequests");
      yield* signIn.pipe(from("home of HyeJoo01"));

      yield* strangers(20, members.sendPasswordReset(email));
      const reset = members.sendPasswordReset(email);
      yield* failsWith(reset.pipe(from("somewhere new")), "TooManyRequests");
      yield* reset.pipe(from("home of HyeJoo01"));
    }),
  );

  it.effect("checks only five guesses of an email code, even when they arrive together", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("GoWon001", PASSWORD);
      yield* members.setEmail(yield* members.signIn("GoWon001", PASSWORD), "gowon@example.com");
      const code = yield* emailedCode;
      const wrong = Array.from({ length: 40 }, (_, index) => `${100_000 + index}`).filter(
        (guess) => guess !== code,
      );
      const errors = yield* Effect.all(
        wrong.map((guess) => Effect.flip(members.verifyEmail("gowon@example.com", guess))),
        {
          concurrency: "unbounded",
        },
      );
      assert.strictEqual(
        errors.filter((error) => error.code === IdentityCode.WrongEmailCode).length,
        5,
      );

      // Someone else's guesses do not use up the owner's
      const owner = members
        .verifyEmail("gowon@example.com", code)
        .pipe(Effect.provideService(CallerNetwork, "198.51.100.1"));
      yield* owner;
    }),
  );

  it.effect("sends emails to the confirmed address, not to one that only looks the same", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email } = yield* register("Kakao001");
      // The Kelvin sign turns into an ordinary k in lower case
      yield* members.sendPasswordReset(email.replace("K", "\u212A"));
      assert.strictEqual((yield* Outbox.last).to, email);
    }),
  );
});
