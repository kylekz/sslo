import { and, eq, ne, sql } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Layer, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { Database, isUniqueViolation } from "../db/Database.ts";
import { guestLogins, players } from "../db/schema.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Tokens } from "../Tokens.ts";

export type Player = typeof players.$inferSelect;

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const random = yield* SecureRandom.SecureRandom;
  const tokens = yield* Tokens;

  /** Creates an account that only the device holding the secret can log in to. */
  const createGuest = Effect.fn("Players.createGuest")(function* () {
    const guestId = yield* random.uuidV4();
    const { token: secret, hash: secretHash } = yield* tokens.generate;
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const playerId = yield* transaction(
      Effect.gen(function* () {
        const [player] = yield* db.insert(players).values({ createdAt: now, headphoneChargedAt: now }).returning({ id: players.id });
        if (player === undefined) return yield* Effect.die("insert returned nothing");
        yield* db.insert(guestLogins).values({ id: guestId, secretHash, playerId: player.id });
        return player.id;
      }),
    );
    return { playerId, guestId, secret };
  }, Effect.orDie);

  const findGuest = Effect.fn("Players.findGuest")(function* (guestId: string, secret: string) {
    const unknown = new GameError({ code: GameCode.UnknownCredentials, reason: "wrong guest login" });
    if (!Schema.is(GuestId)(guestId)) return yield* unknown;
    const rows = yield* db
      .select({ player: players })
      .from(guestLogins)
      .innerJoin(players, eq(players.id, guestLogins.playerId))
      .where(and(eq(guestLogins.id, guestId), eq(guestLogins.secretHash, yield* tokens.hash(secret))))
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

  /** Reads the player and keeps everyone else from changing them until the transaction ends. */
  const lock = Effect.fn("Players.lock")(function* (id: number) {
    const [player] = yield* db.select().from(players).where(eq(players.id, id)).for("update");
    return player ?? (yield* Effect.die(`player ${id} does not exist`));
  }, Effect.orDie);

  const isNicknameTaken = Effect.fn("Players.isNicknameTaken")(function* (nickname: string, by: number) {
    const others = and(eq(sql`lower(${players.nickname})`, nickname.toLowerCase()), ne(players.id, by));
    return (yield* db.$count(players, others)) > 0;
  }, Effect.orDie);

  /** For IDs that come from the client, such as another player's. */
  const find = Effect.fn("Players.find")(function* (id: number) {
    const [player] = yield* db.select().from(players).where(eq(players.id, id)).pipe(Effect.orDie);
    return player ?? (yield* new GameError({ code: GameCode.Generic, reason: `player ${id} does not exist` }));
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
    db.update(players).set({ language }).where(eq(players.id, id)).pipe(Effect.asVoid, Effect.orDie),
  );

  return { createGuest, findGuest, get, lock, find, isNicknameTaken, setNickname, setLanguage };
});

const GuestId = Schema.String.check(Schema.isUUID());

export class Players extends Context.Service<Players, Effect.Success<typeof make>>()("@sslo/server/players/Players") {
  static readonly layer = Layer.effect(Players, make);
}
