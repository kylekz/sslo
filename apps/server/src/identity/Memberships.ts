import { Attempts, type Rule } from "@sslo/auth/Attempts";
import { Credentials } from "@sslo/auth/Credentials";
import { Tokens } from "@sslo/auth/Tokens";
import { Database, isUniqueViolation } from "@sslo/database/Database";
import {
  adminSessions,
  emailCodes,
  guestLogins,
  memberships,
  membershipTokens,
  players,
  sessions,
} from "@sslo/database/schema";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { Array, Context, DateTime, type Duration, Effect, Layer, Option } from "effect";
import { Password, SecureRandom } from "effect/crypto";
import { AppConfig } from "../AppConfig.ts";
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

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const { publicUrl } = yield* AppConfig;
  const passwords = yield* Password.Password;
  const random = yield* SecureRandom.SecureRandom;
  const tokens = yield* Tokens;
  const emails = yield* EmailSender;
  const attempts = yield* Attempts;
  const credentials = yield* Credentials;

  const limit = (rule: Rule, subject: string, owner?: string) =>
    Effect.mapError(attempts.count(rule, subject, owner), () =>
      IdentityError.of("TooManyRequests"),
    );

  /** Many providers deliver name+anything@ to name@, so those count as one address. */
  const limitEmail = Effect.fnUntraced(function* (email: string, owner?: string) {
    yield* limit("anyEmail", "", owner);
    yield* limit("email", email.replace(/\+[^@]*@/, "@"), owner);
  });

  /** A code only fits the address it was sent to, so it cannot confirm one that the member switches to later. */
  const hashCode = (email: string, code: string) => tokens.hash(`${email} ${code}`);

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

  const signIn = (username: string, password: string) =>
    credentials.check(username, password).pipe(
      Effect.catchTags({
        TooManyAttempts: () => Effect.fail(IdentityError.of("TooManyRequests")),
        WrongCredentials: () => Effect.fail(IdentityError.of("WrongCredentials")),
      }),
    );

  /** Sends a new code to the address the member is confirming. Older codes stop working. */
  const sendEmailCode = Effect.fn("Memberships.sendEmailCode")(function* (member: Membership) {
    if (member.email === null) return yield* IdentityError.of("InvalidEmail");
    yield* limitEmail(member.email);
    const code = `${yield* random.intBetween(0, 1_000_000, { halfOpen: true })}`.padStart(6, "0");
    const values = {
      codeHash: yield* hashCode(member.email, code),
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
    const rows = yield* db
      .select({
        membershipId: emailCodes.membershipId,
        address: memberships.email,
        codeHash: emailCodes.codeHash,
      })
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
    const pending = rows.flatMap(({ address, ...row }) =>
      address === null ? [] : [{ ...row, address }],
    );
    // Counted for each code, so asking for a new one gives new guesses
    const open = yield* Effect.filter(pending, ({ codeHash }) =>
      limit("emailCode", codeHash).pipe(
        Effect.as(true),
        Effect.catchTag("IdentityError", () => Effect.succeed(false)),
      ),
    );
    if (open.length === 0) return yield* IdentityError.of("EmailCodeExpired");

    const match = yield* Effect.findFirst(open, ({ address, codeHash }) =>
      Effect.map(hashCode(address, code), (hash) => hash === codeHash),
    ).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.mapError(() => IdentityError.of("WrongEmailCode")),
    );
    yield* transaction(
      Effect.gen(function* () {
        // The member can switch to another address at the same moment, which this must not confirm
        const confirmed = yield* db
          .update(memberships)
          .set({ emailVerifiedAt: now })
          .where(and(eq(memberships.id, match.membershipId), eq(memberships.email, match.address)))
          .returning({ id: memberships.id })
          .pipe(
            Effect.catchIf(isUniqueViolation, () => Effect.fail(IdentityError.of("EmailTaken"))),
            Effect.catchTag("EffectDrizzleQueryError", Effect.die),
          );
        if (confirmed.length === 0) return yield* IdentityError.of("EmailCodeExpired");
        yield* db
          .delete(emailCodes)
          .where(eq(emailCodes.membershipId, match.membershipId))
          .pipe(Effect.orDie);
      }),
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
    const member = Option.getOrUndefined(yield* findByVerifiedEmail(email));
    yield* limitEmail(email, member?.username);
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
    const member = Option.getOrUndefined(yield* findByVerifiedEmail(email));
    yield* limitEmail(email, member?.username);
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
        yield* db
          .delete(adminSessions)
          .where(eq(adminSessions.membershipId, used.membershipId))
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
