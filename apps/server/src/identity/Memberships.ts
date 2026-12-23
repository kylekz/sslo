import { and, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { Array, Context, DateTime, Duration, Effect, Layer, Option } from "effect";
import { Password, SecureRandom } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "../AppConfig.ts";
import { Database, isUniqueViolation } from "../db/Database.ts";
import { emailCodes, membershipTokens, memberships, players, sessions } from "../db/schema.ts";
import { Tokens } from "../Tokens.ts";
import { EmailSender } from "./EmailSender.ts";
import { IdentityError } from "./IdentityError.ts";

export type Membership = typeof memberships.$inferSelect;
type TokenKind = (typeof membershipTokens.$inferSelect)["kind"];

const TOKEN_LIFETIME: Record<TokenKind, Duration.Input> = {
  /** Longer than a login to the game lasts, because the client cannot renew this one while playing. */
  access: "31 days",
  refresh: "90 days",
  password_reset: "1 hour",
};
const EMAIL_CODE_LIFETIME = "15 minutes";
const EMAIL_CODE_ATTEMPTS = 5;

/** A password check is deliberately slow, so these also protect the server from being kept busy. */
const LIMITS = {
  signIn: { limit: 30, window: "15 minutes" },
  email: { limit: 5, window: "1 hour" },
} as const;

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const { publicUrl } = yield* AppConfig;
  const passwords = yield* Password.Password;
  const random = yield* SecureRandom.SecureRandom;
  const tokens = yield* Tokens;
  const emails = yield* EmailSender;
  const limiter = yield* RateLimiter.RateLimiter;

  /** Checked when the username is unknown, so the answer takes as long and does not reveal who has an account. */
  const decoyHash = yield* passwords.hash("decoy");

  const limit = (kind: keyof typeof LIMITS, key: string) =>
    limiter
      .consume({ ...LIMITS[kind], key: `${kind}:${key.toLowerCase()}`, onExceeded: "fail" })
      .pipe(Effect.mapError(() => IdentityError.of("TooManyRequests")));

  const findOne = (condition: ReturnType<typeof eq>) =>
    db.select().from(memberships).where(condition).pipe(Effect.orDie, Effect.map(Array.head));

  const expiry = (lifetime: Duration.Input) =>
    Effect.map(DateTime.now, (now) => DateTime.toDateUtc(DateTime.addDuration(now, lifetime)));

  const issue = Effect.fnUntraced(function* (membershipId: number, kind: TokenKind) {
    const { token, hash } = yield* tokens.generate;
    const expiresAt = yield* expiry(TOKEN_LIFETIME[kind]);
    yield* db.insert(membershipTokens).values({ tokenHash: hash, membershipId, kind, expiresAt });
    return token;
  }, Effect.orDie);

  /** Refresh and reset tokens work once. */
  const redeem = Effect.fnUntraced(function* (token: string, kind: "refresh" | "password_reset") {
    const [row] = yield* db
      .delete(membershipTokens)
      .where(and(eq(membershipTokens.tokenHash, yield* tokens.hash(token)), eq(membershipTokens.kind, kind)))
      .returning();
    const now = DateTime.toDateUtc(yield* DateTime.now);
    return row !== undefined && row.expiresAt > now ? Option.some(row.membershipId) : Option.none();
  }, Effect.orDie);

  const register = Effect.fn("Memberships.register")(function* (username: string, password: string) {
    const passwordHash = yield* Effect.orDie(passwords.hash(password));
    yield* db.insert(memberships).values({ username, passwordHash }).pipe(
      Effect.catchIf(isUniqueViolation, () => Effect.fail(IdentityError.of("UsernameTaken"))),
      Effect.catchTag("EffectDrizzleQueryError", Effect.die),
    );
  });

  const signIn = Effect.fn("Memberships.signIn")(function* (username: string, password: string) {
    yield* limit("signIn", username);
    const found = yield* findOne(eq(sql`lower(${memberships.username})`, username.toLowerCase()));
    const hash = Option.match(found, { onNone: () => decoyHash, onSome: (member) => member.passwordHash });
    const matches = yield* Effect.orDie(passwords.verify(password, hash));
    if (!matches || Option.isNone(found)) return yield* IdentityError.of("WrongCredentials");
    return found.value;
  });

  /** Sends a new code to the address the member is confirming. Older codes stop working. */
  const sendEmailCode = Effect.fn("Memberships.sendEmailCode")(function* (member: Membership) {
    if (member.email === null) return yield* IdentityError.of("InvalidEmail");
    yield* limit("email", member.email);
    const code = `${yield* random.intBetween(0, 1_000_000, { halfOpen: true })}`.padStart(6, "0");
    const values = { codeHash: yield* tokens.hash(code), attempts: 0, expiresAt: yield* expiry(EMAIL_CODE_LIFETIME) };
    yield* db
      .insert(emailCodes)
      .values({ membershipId: member.id, ...values })
      .onConflictDoUpdate({ target: emailCodes.membershipId, set: values })
      .pipe(Effect.orDie);
    yield* emails
      .send({
        to: member.email,
        subject: `${code} is your SuperStar LOONA code`,
        text: `Enter ${code} in the game to confirm your email address. It works for 15 minutes.\n\nIf you did not sign up, you can ignore this email.`,
      })
      .pipe(Effect.mapError(() => IdentityError.of("EmailNotSent")));
  });

  const setEmail = Effect.fn("Memberships.setEmail")(function* (member: Membership, email: string) {
    const owner = yield* findOne(
      and(eq(sql`lower(${memberships.email})`, email.toLowerCase()), isNotNull(memberships.emailVerifiedAt)) ?? sql`false`,
    );
    if (Option.exists(owner, ({ id }) => id !== member.id)) return yield* IdentityError.of("EmailTaken");
    yield* db.update(memberships).set({ email, emailVerifiedAt: null }).where(eq(memberships.id, member.id)).pipe(Effect.orDie);
    yield* sendEmailCode({ ...member, email });
  });

  /** The client only sends the address and the code, and several people may be trying to confirm the same address. */
  const verifyEmail = Effect.fn("Memberships.verifyEmail")(function* (email: string, code: string) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const pending = yield* db
      .select({ membershipId: emailCodes.membershipId, codeHash: emailCodes.codeHash })
      .from(emailCodes)
      .innerJoin(memberships, eq(memberships.id, emailCodes.membershipId))
      .where(
        and(
          eq(sql`lower(${memberships.email})`, email.toLowerCase()),
          isNull(memberships.emailVerifiedAt),
          gt(emailCodes.expiresAt, now),
          lt(emailCodes.attempts, EMAIL_CODE_ATTEMPTS),
        ),
      )
      .pipe(Effect.orDie);
    if (pending.length === 0) return yield* IdentityError.of("EmailCodeExpired");

    const codeHash = yield* tokens.hash(code);
    const match = pending.find((candidate) => candidate.codeHash === codeHash);
    if (match === undefined) {
      const ids = pending.map((candidate) => candidate.membershipId);
      yield* db
        .update(emailCodes)
        .set({ attempts: sql`${emailCodes.attempts} + 1` })
        .where(inArray(emailCodes.membershipId, ids))
        .pipe(Effect.orDie);
      return yield* IdentityError.of("WrongEmailCode");
    }
    yield* transaction(
      Effect.gen(function* () {
        yield* db.update(memberships).set({ emailVerifiedAt: now }).where(eq(memberships.id, match.membershipId));
        yield* db.delete(emailCodes).where(eq(emailCodes.membershipId, match.membershipId));
      }),
    ).pipe(
      Effect.catchIf(isUniqueViolation, () => Effect.fail(IdentityError.of("EmailTaken"))),
      Effect.catchTag("EffectDrizzleQueryError", Effect.die),
    );
  });

  const issueTokens = Effect.fn("Memberships.issueTokens")(function* (membershipId: number) {
    const [access, refresh] = yield* Effect.all([issue(membershipId, "access"), issue(membershipId, "refresh")]);
    return { access, refresh };
  });

  const refresh = Effect.fn("Memberships.refresh")(function* (token: string) {
    const membershipId = yield* redeem(token, "refresh");
    if (Option.isNone(membershipId)) return yield* IdentityError.of("SessionExpired");
    return yield* issueTokens(membershipId.value);
  });

  const findByAccessToken = Effect.fn("Memberships.findByAccessToken")(function* (token: string) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const rows = yield* db
      .select({ member: memberships })
      .from(membershipTokens)
      .innerJoin(memberships, eq(memberships.id, membershipTokens.membershipId))
      .where(
        and(
          eq(membershipTokens.tokenHash, yield* tokens.hash(token)),
          eq(membershipTokens.kind, "access"),
          gt(membershipTokens.expiresAt, now),
        ),
      )
      .pipe(Effect.orDie);
    return Option.map(Array.head(rows), ({ member }) => member);
  });

  const findByVerifiedEmail = (email: string) =>
    findOne(and(eq(sql`lower(${memberships.email})`, email.toLowerCase()), isNotNull(memberships.emailVerifiedAt)) ?? sql`false`);

  /** Succeeds for unknown addresses too. */
  const sendUsername = Effect.fn("Memberships.sendUsername")(function* (email: string) {
    yield* limit("email", email);
    const member = yield* findByVerifiedEmail(email);
    if (Option.isNone(member)) return;
    yield* emails
      .send({ to: email, subject: "Your SuperStar LOONA ID", text: `Your ID is ${member.value.username}.` })
      .pipe(Effect.mapError(() => IdentityError.of("EmailNotSent")));
  });

  /** Succeeds for unknown addresses too, for the same reason. */
  const sendPasswordReset = Effect.fn("Memberships.sendPasswordReset")(function* (email: string) {
    yield* limit("email", email);
    const member = yield* findByVerifiedEmail(email);
    if (Option.isNone(member)) return;
    const token = yield* issue(member.value.id, "password_reset");
    yield* emails
      .send({
        to: email,
        subject: "Reset your SuperStar LOONA password",
        text: `Choose a new password here within the next hour:\n${publicUrl}/reset#${token}\n\nIf you did not ask for this, you can ignore this email.`,
      })
      .pipe(Effect.mapError(() => IdentityError.of("EmailNotSent")));
  });

  /** Also logs the player out everywhere, in case someone else knew the old password. */
  const resetPassword = Effect.fn("Memberships.resetPassword")(function* (token: string, password: string) {
    const passwordHash = yield* Effect.orDie(passwords.hash(password));
    yield* transaction(
      Effect.gen(function* () {
        const membershipId = yield* redeem(token, "password_reset");
        if (Option.isNone(membershipId)) return yield* IdentityError.of("SessionExpired");
        const [member] = yield* db
          .update(memberships)
          .set({ passwordHash })
          .where(eq(memberships.id, membershipId.value))
          .returning({ playerId: memberships.playerId })
          .pipe(Effect.orDie);
        yield* db.delete(membershipTokens).where(eq(membershipTokens.membershipId, membershipId.value)).pipe(Effect.orDie);
        if (member?.playerId != null) yield* db.delete(sessions).where(eq(sessions.playerId, member.playerId)).pipe(Effect.orDie);
      }),
    );
  });

  /** Deletes the member together with their game. */
  const remove = Effect.fn("Memberships.remove")((member: Membership) =>
    transaction(
      Effect.gen(function* () {
        yield* db.delete(memberships).where(eq(memberships.id, member.id));
        if (member.playerId !== null) yield* db.delete(players).where(eq(players.id, member.playerId));
      }),
    ).pipe(Effect.orDie),
  );

  return {
    register,
    signIn,
    setEmail,
    sendEmailCode,
    verifyEmail,
    issueTokens,
    refresh,
    findByAccessToken,
    sendUsername,
    sendPasswordReset,
    resetPassword,
    remove,
  };
});

export class Memberships extends Context.Service<Memberships, Effect.Success<typeof make>>()(
  "@sslo/server/identity/Memberships",
) {
  static readonly layer = Layer.effect(Memberships, make);
}
