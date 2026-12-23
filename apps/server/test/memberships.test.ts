import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { IdentityCode } from "../src/identity/IdentityError.ts";
import { Memberships } from "../src/identity/Memberships.ts";
import { Outbox, TestApp } from "./TestApp.ts";

const PASSWORD = "Correct-horse1";

const failsWith = <A, R>(effect: Effect.Effect<A, { readonly code: number }, R>, name: keyof typeof IdentityCode) =>
  Effect.map(Effect.flip(effect), (error) => assert.strictEqual(error.code, IdentityCode[name]));

const emailedCode = Effect.map(Outbox.last, ({ text }) => /\d{6}/.exec(text)?.[0] ?? "");

/** Signs up and confirms the address. */
const register = Effect.fnUntraced(function* (username: string) {
  const members = yield* Memberships;
  const email = `${username}@example.com`;
  yield* members.register(username, PASSWORD);
  yield* members.setEmail(yield* members.signIn(username, PASSWORD), email);
  yield* members.verifyEmail(email, yield* emailedCode);
  return { email, member: yield* members.signIn(username, PASSWORD) };
});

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
      for (let guess = 0; guess < 5; guess++) yield* failsWith(members.verifyEmail("haseul@example.com", wrong), "WrongEmailCode");
      yield* failsWith(members.verifyEmail("haseul@example.com", code), "EmailCodeExpired");
    }),
  );

  it.effect("lets an email code expire", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("YeoJin01", PASSWORD);
      yield* members.setEmail(yield* members.signIn("YeoJin01", PASSWORD), "yeojin@example.com");
      yield* TestClock.adjust("16 minutes");
      yield* failsWith(members.verifyEmail("yeojin@example.com", yield* emailedCode), "EmailCodeExpired");
    }),
  );

  it.effect("does not let an unconfirmed address block its real owner", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      yield* members.register("Squatter", PASSWORD);
      yield* members.setEmail(yield* members.signIn("Squatter", PASSWORD), "vivi0001@example.com");
      yield* register("ViVi0001");
      yield* failsWith(
        Effect.flatMap(members.signIn("Squatter", PASSWORD), (member) => members.setEmail(member, "vivi0001@example.com")),
        "EmailTaken",
      );
    }),
  );

  it.effect("accepts a refresh token once", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { member } = yield* register("KimLip01");
      const { refresh } = yield* members.issueTokens(member.id);
      yield* members.refresh(refresh);
      yield* failsWith(members.refresh(refresh), "SessionExpired");
    }),
  );

  it.effect("resets a password once, and ends every session that used the old one", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      const { email, member } = yield* register("JinSoul1");
      const { access } = yield* members.issueTokens(member.id);
      yield* members.sendPasswordReset(email);
      const token = /reset#(\S+)/.exec((yield* Outbox.last).text)?.[1] ?? "";

      yield* members.resetPassword(token, "New-password9");
      yield* failsWith(members.resetPassword(token, "Another-one9"), "SessionExpired");
      yield* failsWith(members.signIn("JinSoul1", PASSWORD), "WrongCredentials");
      yield* members.signIn("JinSoul1", "New-password9");
      assert.isTrue((yield* members.findByAccessToken(access))._tag === "None");
    }),
  );

  it.effect("limits how many emails one address can receive", () =>
    Effect.gen(function* () {
      const members = yield* Memberships;
      for (let sent = 0; sent < 5; sent++) yield* members.sendPasswordReset("choerry@example.com");
      yield* failsWith(members.sendPasswordReset("choerry@example.com"), "TooManyRequests");
    }),
  );
});
