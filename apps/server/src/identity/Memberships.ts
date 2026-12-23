import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { Array, Context, DateTime, type Duration, Effect, Layer, Option } from "effect";
import { Password, SecureRandom } from "effect/crypto";
import { RateLimiter } from "effect/persistence";
import { AppConfig } from "../AppConfig.ts";
import { Database, isUniqueViolation } from "../db/Database.ts";
import {
  emailCodes,
  guestLogins,
  memberships,
  membershipTokens,
  players,
  sessions,
} from "../db/schema.ts";
import { CallerNetwork } from "../http/RateLimit.ts";
import { Tokens } from "../Tokens.ts";
import { EmailSender } from "./EmailSender.ts";
import { IdentityError } from "./IdentityError.ts";

export type Membership = typeof memberships.$inferSelect;
type TokenKind = (typeof membershipTokens.$inferSelect)["kind"];

const TOKEN_LIFETIME = {
  /** Longer than a login to the game lasts, because the client cannot renew this one while playing. */
  access: "31 days",
  refresh: "90 days",
  password_reset: "1 hour",
} satisfies Record<TokenKind, Duration.Input>;
const EMAIL_CODE_LIFETIME = "15 minutes";

/** How long a used refresh token still works, in case the reply with the new ones got lost. */
const REFRESH_GRACE = "1 minute";

/**
 * Each rule counts twice: for one network, which stops someone who guesses, and in total, which stops a large group of
 * them. The totals are high, because a stranger must not be able to lock out the owner.
 */
const LIMITS = {
  signIn: { perNetwork: 20, total: 300, window: "15 minutes" },
  email: { perNetwork: 5, total: 20, window: "1 hour" },
  emailCode: { perNetwork: 5, total: 50, window: "15 minutes" },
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

  const limit = Effect.fnUntraced(
    function* (kind: keyof typeof LIMITS, subject: string) {
      const { perNetwork, total, window } = LIMITS[kind];
      const key = `${kind}:${subject.toLowerCase()}`;
      // The network goes first, so requests that it stops do not count towards the total
      yield* limiter.consume({
        limit: perNetwork,
        window,
        key: `${key}:${yield* CallerNetwork}`,
        onExceeded: "fail",
      });
      yield* limiter.consume({ limit: total, window, key, onExceeded: "fail" });
    },
    Effect.mapError(() => IdentityError.of("TooManyRequests")),
  );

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

  const isUsable = Effect.fnUntraced(function* (token: string, kind: TokenKind) {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    return and(
      eq(membershipTokens.tokenHash, yield* tokens.hash(token)),
      eq(membershipTokens.kind, kind),
      gt(membershipTokens.expiresAt, now),
    );
  });

  const register = Effect.fn("Memberships.register")(function* (
    username: string,
    password: string,
  ) {
    const passwordHash = yield* Effect.orDie(passwords.hash(password));
    yield* db
      .insert(memberships)
      .values({ username, passwordHash })
      .pipe(
        Effect.catchIf(isUniqueViolation, () => Effect.fail(IdentityError.of("UsernameTaken"))),
        Effect.catchTag("EffectDrizzleQueryError", Effect.die),
      );
  });

  const signIn = Effect.fn("Memberships.signIn")(function* (username: string, password: string) {
    yield* limit("signIn", username);
    const found = yield* findOne(eq(sql`lower(${memberships.username})`, username.toLowerCase()));
    const hash = Option.match(found, {
      onNone: () => decoyHash,
      onSome: (member) => member.passwordHash,
    });
    const matches = yield* Effect.orDie(passwords.verify(password, hash));
    if (!matches || Option.isNone(found)) return yield* IdentityError.of("WrongCredentials");
    return found.value;
  });

  /** Sends a new code to the address the member is confirming. Older codes stop working. */
  const sendEmailCode = Effect.fn("Memberships.sendEmailCode")(function* (member: Membership) {
    if (member.email === null) return yield* IdentityError.of("InvalidEmail");
    yield* limit("email", member.email);
    const code = `${yield* random.intBetween(0, 1_000_000, { halfOpen: true })}`.padStart(6, "0");
    const values = {
      codeHash: yield* tokens.hash(code),
      expiresAt: yield* expiry(EMAIL_CODE_LIFETIME),
    };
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
      and(
        eq(sql`lower(${memberships.email})`, email.toLowerCase()),
        isNotNull(memberships.emailVerifiedAt),
      ) ?? sql`false`,
    );
    if (Option.exists(owner, ({ id }) => id !== member.id))
      return yield* IdentityError.of("EmailTaken");
    yield* db
      .update(memberships)
      .set({ email, emailVerifiedAt: null })
      .where(eq(memberships.id, member.id))
      .pipe(Effect.orDie);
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
        ),
      )
      .pipe(Effect.orDie);
    // Counted for each code, so asking for a new one gives new guesses
    const open = yield* Effect.filter(pending, ({ codeHash }) =>
      limit("emailCode", codeHash).pipe(
        Effect.as(true),
        Effect.catchTag("IdentityError", () => Effect.succeed(false)),
      ),
    );
    if (open.length === 0) return yield* IdentityError.of("EmailCodeExpired");

    const codeHash = yield* tokens.hash(code);
    const match = open.find((candidate) => candidate.codeHash === codeHash);
    if (match === undefined) return yield* IdentityError.of("WrongEmailCode");
    yield* transaction(
      Effect.gen(function* () {
        yield* db
          .update(memberships)
          .set({ emailVerifiedAt: now })
          .where(eq(memberships.id, match.membershipId));
        yield* db.delete(emailCodes).where(eq(emailCodes.membershipId, match.membershipId));
      }),
    ).pipe(
      Effect.catchIf(isUniqueViolation, () => Effect.fail(IdentityError.of("EmailTaken"))),
      Effect.catchTag("EffectDrizzleQueryError", Effect.die),
    );
  });

  const issueTokens = Effect.fn("Memberships.issueTokens")(function* (membershipId: number) {
    const [access, refresh] = yield* Effect.all([
      issue(membershipId, "access"),
      issue(membershipId, "refresh"),
    ]);
    return { access, refresh };
  });

  /**
   * Swaps a refresh token for new ones. Without the
   * short grace, a lost reply would make the client forget its login.
   */
  const refresh = Effect.fn("Memberships.refresh")((token: string) =>
    transaction(
      Effect.gen(function* () {
        const expiresAt = yield* expiry(REFRESH_GRACE);
        const [used] = yield* db
          .update(membershipTokens)
          .set({ expiresAt: sql`least(${membershipTokens.expiresAt}, ${expiresAt})` })
          .where(yield* isUsable(token, "refresh"))
          .returning()
          .pipe(Effect.orDie);
        if (used === undefined) return yield* IdentityError.of("SessionExpired");
        return yield* issueTokens(used.membershipId);
      }),
    ),
  );

  const findByAccessToken = Effect.fn("Memberships.findByAccessToken")(function* (token: string) {
    const rows = yield* db
      .select({ member: memberships })
      .from(membershipTokens)
      .innerJoin(memberships, eq(memberships.id, membershipTokens.membershipId))
      .where(yield* isUsable(token, "access"))
      .pipe(Effect.orDie);
    return Option.map(Array.head(rows), ({ member }) => member);
  });

  const findByVerifiedEmail = (email: string) =>
    findOne(
      and(
        eq(sql`lower(${memberships.email})`, email.toLowerCase()),
        isNotNull(memberships.emailVerifiedAt),
      ) ?? sql`false`,
    );

  /**
   * Succeeds for unknown addresses too. The email goes to the stored
   * address, because one that only looks the same to the database could belong to someone else.
   */
  const sendUsername = Effect.fn("Memberships.sendUsername")(function* (email: string) {
    yield* limit("email", email);
    const member = Option.getOrUndefined(yield* findByVerifiedEmail(email));
    if (member?.email == null) return;
    yield* emails
      .send({
        to: member.email,
        subject: "Your SuperStar LOONA ID",
        text: `Your ID is ${member.username}.`,
      })
      .pipe(Effect.mapError(() => IdentityError.of("EmailNotSent")));
  });

  /** Succeeds for unknown addresses too, for the same reason. */
  const sendPasswordReset = Effect.fn("Memberships.sendPasswordReset")(function* (email: string) {
    yield* limit("email", email);
    const member = Option.getOrUndefined(yield* findByVerifiedEmail(email));
    if (member?.email == null) return;
    const token = yield* issue(member.id, "password_reset");
    yield* emails
      .send({
        to: member.email,
        subject: "Reset your SuperStar LOONA password",
        text: `Choose a new password here within the next hour:\n${publicUrl}/reset#${token}\n\nIf you did not ask for this, you can ignore this email.`,
      })
      .pipe(Effect.mapError(() => IdentityError.of("EmailNotSent")));
  });

  /**
   * Also ends every login of the player, in case someone else knew the old password. That includes a guest login that
   * was made to disconnect the member but has not been used yet.
   */
  const resetPassword = Effect.fn("Memberships.resetPassword")(function* (
    token: string,
    password: string,
  ) {
    const usable = yield* isUsable(token, "password_reset");
    const isKnown = (yield* db.$count(membershipTokens, usable).pipe(Effect.orDie)) > 0;
    // Hashing is slow on purpose, so nobody can make the server do it with a made-up token
    if (!isKnown) return yield* IdentityError.of("SessionExpired");
    const passwordHash = yield* Effect.orDie(passwords.hash(password));
    yield* transaction(
      Effect.gen(function* () {
        const [used] = yield* db
          .delete(membershipTokens)
          .where(usable)
          .returning()
          .pipe(Effect.orDie);
        if (used === undefined) return yield* IdentityError.of("SessionExpired");
        const [member] = yield* db
          .update(memberships)
          .set({ passwordHash })
          .where(eq(memberships.id, used.membershipId))
          .returning({ playerId: memberships.playerId })
          .pipe(Effect.orDie);
        yield* db
          .delete(membershipTokens)
          .where(eq(membershipTokens.membershipId, used.membershipId))
          .pipe(Effect.orDie);
        if (member?.playerId == null) return;
        yield* db.delete(sessions).where(eq(sessions.playerId, member.playerId)).pipe(Effect.orDie);
        yield* db
          .delete(guestLogins)
          .where(eq(guestLogins.playerId, member.playerId))
          .pipe(Effect.orDie);
      }),
    );
  });

  /** Deletes the member together with their game. */
  const remove = Effect.fn("Memberships.remove")((member: Membership) =>
    transaction(
      Effect.gen(function* () {
        yield* db.delete(memberships).where(eq(memberships.id, member.id));
        if (member.playerId !== null)
          yield* db.delete(players).where(eq(players.id, member.playerId));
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
