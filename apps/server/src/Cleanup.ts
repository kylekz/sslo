import { Database } from "@sslo/database/Database";
import {
  adminSessions,
  cardDesigns,
  emailCodes,
  mail,
  memberships,
  membershipTokens,
  missionProgress,
  pictures,
  players,
  playTime,
  sessions,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import { and, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { DateTime, Effect, Layer, Schedule } from "effect";

/** The game creates a guest as soon as someone taps the button, and many never choose a nickname. */
const ABANDONED_AFTER = { days: 7 };

/** How long finished missions and opened mail stay, in case a player asks about them. */
const HISTORY = { days: 30 };

const pathOfPicture = sql`'/custom/' || ${pictures.hash} || '.png'`;

export const cleanUp = Effect.fn("cleanUp")(
  function* () {
    const { db } = yield* Database;
    const now = yield* DateTime.now;
    const today = DateTime.toDateUtc(now);
    const abandoned = DateTime.toDateUtc(DateTime.subtractDuration(now, ABANDONED_AFTER));
    const old = DateTime.toDateUtc(DateTime.subtractDuration(now, HISTORY));
    yield* db.delete(membershipTokens).where(lt(membershipTokens.expiresAt, today));
    yield* db.delete(emailCodes).where(lt(emailCodes.expiresAt, today));
    yield* db.delete(sessions).where(lt(sessions.expiresAt, today));
    yield* db.delete(adminSessions).where(lt(adminSessions.expiresAt, today));
    yield* db.delete(mail).where(or(lt(mail.expiresAt, today), lt(mail.takenAt, old)));
    yield* db.delete(missionProgress).where(lt(missionProgress.createdAt, old));
    yield* db.delete(playTime).where(lt(playTime.startedAt, old));
    yield* db.delete(pictures).where(
      and(
        // Someone may be about to use a new one
        lt(pictures.createdAt, DateTime.toDateUtc(DateTime.subtract(now, { days: 1 }))),
        notExists(
          db
            .select({ one: sql`1` })
            .from(cardDesigns)
            .where(
              sql`${pathOfPicture} in (${cardDesigns.smallPicture}, ${cardDesigns.largePicture})`,
            ),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(themes)
            .where(sql`${pathOfPicture} in (${themes.smallName}, ${themes.largeName})`),
        ),
        notExists(
          db
            .select({ one: sql`1` })
            .from(themeReleases)
            .where(
              sql`${pathOfPicture} in (${themeReleases.tenPicture}, ${themeReleases.onePicture}, ${themeReleases.backdrop})`,
            ),
        ),
      ),
    );
    yield* db.delete(players).where(
      and(
        isNull(players.nickname),
        lt(players.createdAt, abandoned),
        notExists(
          db
            .select({ one: sql`1` })
            .from(memberships)
            .where(sql`${memberships.playerId} = ${players.id}`),
        ),
      ),
    );
  },
  Effect.catchCause((cause) => Effect.logError("Cleanup failed, trying again next time", cause)),
);

/** Removes data nobody can use any more. Safe to run on several servers at once. */
export const CleanupLive = Layer.effectDiscard(
  Effect.forkScoped(cleanUp().pipe(Effect.repeat(Schedule.jittered(Schedule.spaced("1 hour"))))),
);
