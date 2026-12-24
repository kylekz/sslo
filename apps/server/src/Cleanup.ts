import { momentOf } from "@sslo/content/koreanDays";
import { Database } from "@sslo/database/Database";
import {
  adminSessions,
  emailCodes,
  mail,
  memberships,
  membershipTokens,
  missionProgress,
  players,
  playTime,
  sessions,
} from "@sslo/database/schema";
import { and, isNotNull, isNull, lt, notExists, notInArray, or, sql } from "drizzle-orm";
import { DateTime, Effect, Layer, Schedule } from "effect";
import { LiveContent } from "./content/LiveContent.ts";

/** The game creates a guest as soon as someone taps the button, and many never choose a nickname. */
const ABANDONED_AFTER = { days: 7 };

/** How long finished missions and opened mail stay at most, in case a player asks about them. */
const HISTORY = { days: 30 };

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
    // An event can run for longer than that, so its missions stay for as long after its end
    const { content } = yield* (yield* LiveContent).current;
    const recentRuns = content.events.filter(({ endsAt }) => momentOf(endsAt) > old.getTime());
    yield* db.delete(missionProgress).where(
      and(
        lt(missionProgress.createdAt, old),
        or(
          isNotNull(missionProgress.period),
          notInArray(
            missionProgress.runId,
            recentRuns.map(({ id }) => id),
          ),
        ),
      ),
    );
    yield* db.delete(playTime).where(lt(playTime.startedAt, old));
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
