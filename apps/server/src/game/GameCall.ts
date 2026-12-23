import { eq } from "drizzle-orm";
import { Context, Effect, Ref, Schema } from "effect";
import { Database } from "../db/Database.ts";
import { players } from "../db/schema.ts";
import type { Player } from "../players/Players.ts";
import { Sessions } from "../players/Sessions.ts";
import type { GameError } from "./GameError.ts";
import { Pushes } from "./Pushes.ts";

/** A message for one of the client's own listeners, delivered alongside a normal reply. */
export type Invoke = { readonly method: string; readonly params: ReadonlyArray<unknown> };

export type Reply = { readonly result: unknown; readonly invoke: ReadonlyArray<Invoke> };

export const reply = (result: unknown = null, ...invoke: ReadonlyArray<Invoke>): Reply => ({ result, invoke });

export class CurrentPlayer extends Context.Service<CurrentPlayer, { readonly id: number }>()(
  "@sslo/server/game/CurrentPlayer",
) {}

type Failure = GameError | Schema.SchemaError;

/** One request the game can make, named by the class and method it sends. */
export type GameCall<R> = {
  readonly name: string;
  readonly run: (params: ReadonlyArray<unknown>) => Effect.Effect<Reply, Failure, R>;
};

/** The player's own row, locked until the transaction ends. */
export class LockedPlayer extends Context.Service<LockedPlayer, Player>()("@sslo/server/game/LockedPlayer") {}

type Handler<P extends Schema.Tuple.Elements, R> = (
  params: Schema.Tuple<P>["Type"],
) => Effect.Effect<Reply, GameError, R>;

/** Ignores extra parameters, which the client adds for some calls. */
const decoder = <const P extends Schema.Tuple.Elements>(params: P) => {
  const decode = Schema.decodeUnknownEffect(Schema.Tuple(params));
  return (input: ReadonlyArray<unknown>) => decode(input.slice(0, params.length));
};

/** A call made before logging in. */
export const publicCall = <const P extends Schema.Tuple.Elements, R>(
  name: string,
  params: P,
  handle: Handler<P, R>,
) => {
  const decode = decoder(params);
  return { name, run: (input: ReadonlyArray<unknown>) => Effect.flatMap(decode(input), handle) };
};

const credentials = decoder([Schema.Int, Schema.NullOr(Schema.String)]);

/** A call made by a logged-in player. The client puts its account ID and session token in front of the parameters. */
export const playerCall = <const P extends Schema.Tuple.Elements, R>(
  name: string,
  params: P,
  handle: Handler<P, R>,
) => {
  const decode = decoder(params);
  const run = Effect.fnUntraced(function* (input: ReadonlyArray<unknown>) {
    const [id, token] = yield* credentials(input);
    yield* (yield* Sessions).require(id, token);
    const decoded = yield* decode(input.slice(2));
    return yield* handle(decoded).pipe(Effect.provideService(CurrentPlayer, { id }));
  });
  return { name, run };
};

/**
 * A call that changes what the player owns. Holding the player's row until the end makes their calls run one at a
 * time, so two purchases sent together cannot spend the same balance, and a failure undoes everything.
 */
export const playerTransaction = <const P extends Schema.Tuple.Elements, R>(
  name: string,
  params: P,
  handle: Handler<P, R>,
) =>
  playerCall(
    name,
    params,
    Effect.fnUntraced(function* (decoded: Schema.Tuple<P>["Type"]) {
      const { db, transaction } = yield* Database;
      const { id } = yield* CurrentPlayer;
      return yield* transaction(
        Effect.gen(function* () {
          const [player] = yield* Effect.orDie(db.select().from(players).where(eq(players.id, id)).for("update"));
          if (player === undefined) return yield* Effect.die(`player ${id} does not exist`);
          const pushes = yield* Ref.make<ReadonlyArray<Invoke>>([]);
          const { result, invoke } = yield* handle(decoded).pipe(
            Effect.provideService(LockedPlayer, player),
            Effect.provideService(Pushes, pushes),
          );
          return reply(result, ...invoke, ...(yield* Ref.get(pushes)));
        }),
      );
    }),
  );
