import { Database } from "@sslo/database/Database";
import { memberships } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { Password } from "effect/crypto";
import { Attempts } from "./Attempts.ts";

export class WrongCredentials extends Schema.TaggedError<WrongCredentials>()(
  "WrongCredentials",
  {},
) {}

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const attempts = yield* Attempts;
  const passwords = yield* Password.Password;

  /** Checked when the username is unknown, so the answer takes as long and does not reveal who has an account. */
  const decoyHash = yield* passwords.hash("decoy");

  /** Finds the member with this username and password. The username's case does not matter. */
  const check = Effect.fn("Credentials.check")(function* (username: string, password: string) {
    yield* attempts.count("signIn", username, username);
    const [member] = yield* db
      .select()
      .from(memberships)
      .where(eq(sql`lower(${memberships.username})`, username.toLowerCase()))
      .pipe(Effect.orDie);
    const matches = yield* Effect.orDie(
      passwords.verify(password, member?.passwordHash ?? decoyHash),
    );
    if (!matches || member === undefined) return yield* new WrongCredentials();
    yield* attempts.remember(username);
    return member;
  });

  return { check };
});

export class Credentials extends Context.Service<Credentials, Effect.Success<typeof make>>()(
  "@sslo/auth/Credentials",
) {
  static readonly layer = Layer.effect(Credentials, make);
}
