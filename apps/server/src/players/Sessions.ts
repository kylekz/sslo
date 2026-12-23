import { Tokens } from "@sslo/auth/Tokens";
import { Database } from "@sslo/database/Database";
import { sessions } from "@sslo/database/schema";
import { and, eq, gt } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Layer, Option } from "effect";
import { GameCode, GameError } from "../game/GameError.ts";

const LIFETIME = { days: 30 };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const tokens = yield* Tokens;

  /** Logs the player in on this device and out everywhere else. Callers must hold the player's row. */
  const open = Effect.fn("Sessions.open")(function* (playerId: number) {
    const { token, hash } = yield* tokens.generate;
    const now = yield* DateTime.now;
    const createdAt = DateTime.toDateUtc(now);
    const expiresAt = DateTime.toDateUtc(DateTime.addDuration(now, LIFETIME));
    yield* db
      .update(sessions)
      .set({ isReplaced: true })
      .where(and(eq(sessions.playerId, playerId), eq(sessions.isReplaced, false)));
    yield* db.insert(sessions).values({ tokenHash: hash, playerId, createdAt, expiresAt });
    return token;
  }, Effect.orDie);

  /** Fails unless the token is the player's current login, and returns when that was. */
  const require = Effect.fn("Sessions.require")(function* (playerId: number, token: string | null) {
    const expired = new GameError({ code: GameCode.SessionExpired, reason: "no valid session" });
    if (token === null) return yield* expired;
    const rows = yield* db
      .select({ isReplaced: sessions.isReplaced, createdAt: sessions.createdAt })
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, yield* tokens.hash(token)),
          eq(sessions.playerId, playerId),
          gt(sessions.expiresAt, DateTime.toDateUtc(yield* DateTime.now)),
        ),
      )
      .pipe(Effect.orDie);
    const session = Array.head(rows);
    if (Option.isNone(session)) return yield* expired;
    if (session.value.isReplaced) {
      return yield* new GameError({
        code: GameCode.LoggedInElsewhere,
        reason: "replaced by a newer login",
      });
    }
    return session.value.createdAt;
  });

  return { open, require };
});

export class Sessions extends Context.Service<Sessions, Effect.Success<typeof make>>()(
  "@sslo/server/players/Sessions",
) {
  static readonly layer = Layer.effect(Sessions, make);
}
