import { Tokens } from "@sslo/auth/Tokens";
import { Database, isUniqueViolation } from "@sslo/database/Database";
import { guestLogins, players } from "@sslo/database/schema";
import { and, eq, like, ne, sql } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Layer, Schema, Semaphore } from "effect";
import { SecureRandom } from "effect/crypto";
import { GameCode, GameError } from "../game/GameError.ts";

const SEARCH_RESULTS = 20;

export type Player = typeof players.$inferSelect;

/** The game makes its calls one after another, so only a modified client gets this far. */
const LONGEST_QUEUE = 20;

/** Lets one effect run at a time for each player, in the order they arrive. */
const makeQueues = () => {
  const queues = new Map<number, { readonly turn: Semaphore.Semaphore; length: number }>();

  const run = <A, E, R>(id: number, effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      Effect.suspend(() => {
        const queue = queues.get(id) ?? { turn: Semaphore.makeUnsafe(1), length: 0 };
        if (queue.length >= LONGEST_QUEUE) {
          return Effect.fail(
            new GameError({
              code: GameCode.Generic,
              reason: `too many calls at once from player ${id}`,
            }),
          );
        }
        queue.length += 1;
        queues.set(id, queue);
        return Effect.succeed(queue);
      }),
      (queue) => queue.turn.withPermits(1)(effect),
      (queue) =>
        Effect.sync(() => {
          queue.length -= 1;
          if (queue.length === 0) queues.delete(id);
        }),
    );

  return { run };
};

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const random = yield* SecureRandom.SecureRandom;
  const tokens = yield* Tokens;
  const queues = makeQueues();

  const replaceGuestLogin = Effect.fn("Players.replaceGuestLogin")(function* (
    playerId: number,
    endsMembership: boolean,
  ) {
    const guestId = yield* random.uuidV4();
    const { token: secret, hash: secretHash } = yield* tokens.generate;
    yield* db.delete(guestLogins).where(eq(guestLogins.playerId, playerId));
    yield* db.insert(guestLogins).values({ id: guestId, secretHash, playerId, endsMembership });
    return { playerId, guestId, secret };
  }, Effect.orDie);

  /** Creates an account that only the device holding the secret can log in to. */
  const createGuest = Effect.fn("Players.createGuest")(function* () {
    const now = DateTime.toDateUtc(yield* DateTime.now);
    return yield* transaction(
      Effect.gen(function* () {
        const [player] = yield* db
          .insert(players)
          .values({ createdAt: now, headphoneChargedAt: now })
          .returning({ id: players.id });
        if (player === undefined) return yield* Effect.die("insert returned nothing");
        return yield* replaceGuestLogin(player.id, false);
      }),
    );
  }, Effect.orDie);

  const findGuest = Effect.fn("Players.findGuest")(function* (guestId: string, secret: string) {
    const unknown = new GameError({
      code: GameCode.UnknownCredentials,
      reason: "wrong guest login",
    });
    if (!Schema.is(GuestId)(guestId)) return yield* unknown;
    const rows = yield* db
      .select({ player: players })
      .from(guestLogins)
      .innerJoin(players, eq(players.id, guestLogins.playerId))
      .where(
        and(eq(guestLogins.id, guestId), eq(guestLogins.secretHash, yield* tokens.hash(secret))),
      )
      .pipe(Effect.orDie);
    return yield* Array.head(rows).pipe(
      Effect.fromOption,
      Effect.mapBoth({ onFailure: () => unknown, onSuccess: ({ player }) => player }),
    );
  });

  const get = Effect.fn("Players.get")(function* (id: number) {
    const [player] = yield* db.select().from(players).where(eq(players.id, id));
    return player ?? (yield* Effect.die(`player ${id} does not exist`));
  }, Effect.orDie);

  /**
   * Runs a transaction that no other change to the same player can overlap. The row lock also holds between several
   * servers. The queue in front of it makes sure that one player only ever occupies one database connection.
   */
  const exclusively = <A, E, R>(id: number, use: (player: Player) => Effect.Effect<A, E, R>) =>
    queues.run(
      id,
      transaction(
        Effect.gen(function* () {
          const [player] = yield* db
            .select()
            .from(players)
            .where(eq(players.id, id))
            .for("update")
            .pipe(Effect.orDie);
          if (player === undefined) {
            return yield* new GameError({
              code: GameCode.SessionExpired,
              reason: `player ${id} was deleted`,
            });
          }
          return yield* use(player);
        }),
      ),
    );

  const isNicknameTaken = Effect.fn("Players.isNicknameTaken")(function* (
    nickname: string,
    by: number,
  ) {
    const others = and(
      eq(sql`lower(${players.nickname})`, nickname.toLowerCase()),
      ne(players.id, by),
    );
    return (yield* db.$count(players, others)) > 0;
  }, Effect.orDie);

  /** For IDs that come from the client, such as another player's. */
  const find = Effect.fn("Players.find")(function* (id: number) {
    const [player] = yield* db.select().from(players).where(eq(players.id, id)).pipe(Effect.orDie);
    return (
      player ??
      (yield* new GameError({ code: GameCode.Generic, reason: `player ${id} does not exist` }))
    );
  });

  const setNickname = Effect.fn("Players.setNickname")((id: number, nickname: string) =>
    db
      .update(players)
      .set({ nickname })
      .where(eq(players.id, id))
      .pipe(
        Effect.asVoid,
        Effect.catchIf(isUniqueViolation, () =>
          Effect.fail(new GameError({ code: GameCode.NicknameTaken, reason: "nickname in use" })),
        ),
        Effect.catchTag("EffectDrizzleQueryError", Effect.die),
      ),
  );

  const setLanguage = Effect.fn("Players.setLanguage")((id: number, language: number) =>
    db
      .update(players)
      .set({ language })
      .where(eq(players.id, id))
      .pipe(Effect.asVoid, Effect.orDie),
  );

  /** Finds players by the start of their nickname. */
  const search = Effect.fn("Players.search")((start: string) =>
    db
      .select()
      .from(players)
      .where(
        like(sql`lower(${players.nickname})`, `${start.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`),
      )
      .orderBy(sql`lower(${players.nickname})`)
      .limit(SEARCH_RESULTS)
      .pipe(Effect.orDie),
  );

  return {
    createGuest,
    replaceGuestLogin,
    search,
    findGuest,
    get,
    exclusively,
    find,
    isNicknameTaken,
    setNickname,
    setLanguage,
  };
});

const GuestId = Schema.String.check(Schema.isUUID());

export class Players extends Context.Service<Players, Effect.Success<typeof make>>()(
  "@sslo/server/players/Players",
) {
  static readonly layer = Layer.effect(Players, make);
}
