import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { and, eq, gt } from "drizzle-orm";
import { Context, DateTime, Duration, Effect, Layer, Schema } from "effect";
import { Credentials } from "./Credentials.ts";
import { Tokens } from "./Tokens.ts";

/** Short, because this login can change the game for everyone. */
export const ADMIN_SESSION_LIFETIME = Duration.hours(12);

/** The cookie in which the browser keeps the token of the login. */
export const ADMIN_SESSION_COOKIE = "sslo_admin";

export type Admin = { readonly id: number; readonly username: string };

/** The password was right, but the member may not use the admin panel. */
export class NotAnAdmin extends Schema.TaggedError<NotAnAdmin>()("NotAnAdmin", {}) {}

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const credentials = yield* Credentials;
  const tokens = yield* Tokens;

  /** Returns the token that proves the login. */
  const signIn = Effect.fn("AdminSessions.signIn")(function* (username: string, password: string) {
    const member = yield* credentials.check(username, password);
    if (!member.isAdmin) return yield* new NotAnAdmin();
    const { token, hash } = yield* tokens.generate;
    const now = yield* DateTime.now;
    yield* db
      .insert(adminSessions)
      .values({
        tokenHash: hash,
        membershipId: member.id,
        createdAt: DateTime.toDateUtc(now),
        expiresAt: DateTime.toDateUtc(DateTime.addDuration(now, ADMIN_SESSION_LIFETIME)),
      })
      .pipe(Effect.orDie);
    return token;
  });

  /** Looks at the flag every time, so taking it away locks an admin out at once. */
  const find = Effect.fn("AdminSessions.find")(function* (token: string) {
    const [admin] = yield* db
      .select({ id: memberships.id, username: memberships.username })
      .from(adminSessions)
      .innerJoin(memberships, eq(memberships.id, adminSessions.membershipId))
      .where(
        and(
          eq(adminSessions.tokenHash, yield* tokens.hash(token)),
          eq(memberships.isAdmin, true),
          gt(adminSessions.expiresAt, DateTime.toDateUtc(yield* DateTime.now)),
        ),
      );
    return admin satisfies Admin | undefined;
  }, Effect.orDie);

  const signOut = Effect.fn("AdminSessions.signOut")(function* (token: string) {
    yield* db.delete(adminSessions).where(eq(adminSessions.tokenHash, yield* tokens.hash(token)));
  }, Effect.orDie);

  return { signIn, find, signOut };
});

export class AdminSessions extends Context.Service<AdminSessions, Effect.Success<typeof make>>()(
  "@sslo/auth/AdminSessions",
) {
  static readonly layer = Layer.effect(AdminSessions, make);
}
