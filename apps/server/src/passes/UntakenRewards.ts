import { EventRun, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import type { StarPass } from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { contentRevisions, passProgress, passRewards } from "@sslo/database/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Equal, Layer, Schema } from "effect";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { CLOCK_TOLERANCE } from "../events/runs.ts";
import { Players } from "../players/Players.ts";
import { openRewards } from "./StarPasses.ts";

/** A message with more cards than this could wait for a long time until there is room for all of them. */
const MOST_CARDS = 10;

/** Puts equal things together, so that a whole pass is about 30 messages instead of 90. Packs stay as they are. */
const combine = (prizes: ReadonlyArray<Prize>): ReadonlyArray<Prize> => {
  const stacks = new Map<string, Prize>();
  for (const [index, prize] of prizes.entries()) {
    const key = "quantity" in prize ? JSON.stringify({ ...prize, quantity: 0 }) : `${index}`;
    const stack = stacks.get(key);
    stacks.set(
      key,
      "quantity" in prize && stack !== undefined && "quantity" in stack
        ? { ...prize, quantity: prize.quantity + stack.quantity }
        : prize,
    );
  }
  return [...stacks.values()].flatMap((stack): ReadonlyArray<Prize> => {
    if (stack.kind !== "single_cards" && stack.kind !== "power_ups") return [stack];
    return Array.from({ length: Math.ceil(stack.quantity / MOST_CARDS) }, (_, index) => ({
      ...stack,
      quantity: Math.min(stack.quantity - index * MOST_CARDS, MOST_CARDS),
    }));
  });
};

const isRun = Schema.is(EventRun);

type LastPublication = { readonly revision: number; readonly pass: StarPass };

/** Whether the player's game can show all rewards. It would stop at something new, so that waits for the next login. */
const knows = (login: Revision, { revision, pass }: LastPublication): boolean =>
  login.id >= revision ||
  login.catalog.events.some(
    (event) =>
      event.kind === "star_pass" &&
      event.code === pass.code &&
      Equal.equals(event.levels, pass.levels),
  );

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;
  const players = yield* Players;
  const rewards = yield* Rewards;

  /** The last publication of each run that is over. That can only change if there is a new one. */
  const known = { newest: 0, runs: new Map<number, LastPublication | undefined>() };

  /**
   * The last publication in which a run was on. Its levels are the last ones that a player could take. The run can be off
   * the schedule since, and staff can have changed the pass for another run.
   */
  const lastPublicationOf = Effect.fn("UntakenRewards.lastPublicationOf")(function* (
    runId: number,
  ) {
    const { id: newest } = yield* live.current;
    if (known.newest !== newest) {
      known.runs.clear();
      known.newest = newest;
    }
    if (known.runs.has(runId)) return known.runs.get(runId);
    const publications = yield* db
      .select({
        id: contentRevisions.id,
        publishedAt: contentRevisions.publishedAt,
        run: sql<unknown>`jsonb_path_query_first(${contentRevisions.content},
          '$.events[*] ? (@.id == $run)', jsonb_build_object('run', ${runId}::int))`,
      })
      .from(contentRevisions)
      .orderBy(desc(contentRevisions.id))
      .pipe(Effect.orDie);
    let replacedAt = Infinity;
    for (const { id, publishedAt, run } of publications) {
      const from = publishedAt.getTime();
      const to = replacedAt;
      replacedAt = from;
      if (!isRun(run)) continue;
      const isOn =
        Math.max(momentOf(run.startsAt) - CLOCK_TOLERANCE, from) <
        Math.min(momentOf(run.endsAt), to);
      if (!isOn) continue;
      const pass = (yield* live.find(id))?.catalog.events.find((event) => isRunOf(run, event));
      if (pass?.kind !== "star_pass") continue;
      const last = { revision: id, pass };
      known.runs.set(runId, last);
      return last;
    }
    known.runs.set(runId, undefined);
    return undefined;
  });

  /** The passes of a player that are over, and whose rewards nobody has looked through yet. */
  const findOver = Effect.fnUntraced(function* (playerId: number) {
    const open = yield* db
      .select()
      .from(passProgress)
      .where(and(eq(passProgress.playerId, playerId), isNull(passProgress.settledAt)))
      .pipe(Effect.orDie);
    if (open.length === 0) return [];
    const { content } = yield* live.current;
    const { epochMilliseconds: time } = yield* DateTime.now;
    return open.filter(({ runId }) => {
      const run = content.events.find(({ id }) => id === runId);
      // One that staff moved to a later time still comes back
      return run === undefined || momentOf(run.endsAt) <= time;
    });
  });

  /**
   * Sends the rewards of passes that are over to the mailbox, if the player has reached but not taken them. It waits
   * until the player's game asks for the mailbox, so that nobody collects mail while they are away, and all of it is
   * there for as long as other mail once they are back.
   *
   * Claims hold the player's row as well, and look at the same rows of `pass_rewards`. So there is no moment in which a
   * reward can be claimed and sent, and whatever is refused after the end is sent here.
   */
  const settle = Effect.fn("UntakenRewards.settle")(
    function* (playerId: number) {
      if ((yield* findOver(playerId)).length === 0) return;
      yield* players.exclusively(
        playerId,
        Effect.fnUntraced(function* ({ id }) {
          const login = yield* live.atLogin;
          // Another server can have been faster
          for (const progress of yield* findOver(id)) {
            const { runId } = progress;
            const last = yield* lastPublicationOf(runId);
            if (last !== undefined && !knows(login, last)) continue;
            const isTheirs = and(eq(passRewards.playerId, id), eq(passRewards.runId, runId));
            const taken = yield* db.select().from(passRewards).where(isTheirs);
            const left =
              last === undefined ? [] : openRewards({ pass: last.pass, progress, taken });
            const now = DateTime.toDateUtc(yield* DateTime.now);
            if (last !== undefined && left.length > 0) {
              yield* db.insert(passRewards).values(
                left.map(({ level, isPremium }) => ({
                  playerId: id,
                  runId,
                  level,
                  isPremium,
                  createdAt: now,
                })),
              );
              const name = last.pass.name.english;
              yield* rewards.leave(id, combine(left.map(({ prize }) => prize)), ({ kind }) => ({
                // The game has no name for these, and only writes "<Message>" in front
                subject: kind === "profile_set" ? `Profile pictures from ${name}` : name,
                description: "You reached these rewards, but did not take them before the end.",
              }));
            }
            yield* db
              .update(passProgress)
              .set({ settledAt: now })
              .where(and(eq(passProgress.playerId, id), eq(passProgress.runId, runId)));
          }
        }, Effect.orDie),
      );
    },
    // Nobody should lose their mailbox and the lobby over this. The next time, it tries again
    Effect.catchCause((cause) => Effect.logError("Untaken rewards were not sent", cause)),
  );

  return { settle };
});

/** What players left behind in star passes that are over. */
export class UntakenRewards extends Context.Service<UntakenRewards, Effect.Success<typeof make>>()(
  "@sslo/server/passes/UntakenRewards",
) {
  static readonly layer = Layer.effect(UntakenRewards, make);
}
