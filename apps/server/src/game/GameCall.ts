import { Context, Effect, Ref, Schema } from "effect";
import type { Json } from "../json.ts";
import { type Deed, Deeds } from "../missions/deeds.ts";
import { Missions } from "../missions/Missions.ts";
import { type Player, Players } from "../players/Players.ts";
import { Sessions } from "../players/Sessions.ts";
import { CurrentPlayer } from "./CurrentPlayer.ts";
import type { GameError } from "./GameError.ts";

export { CurrentPlayer } from "./CurrentPlayer.ts";

/** A message for one of the client's own listeners, delivered alongside a normal reply. */
export type Invoke = { readonly method: string; readonly params: ReadonlyArray<Json> };

export type Reply = {
  /** Only for the few calls that change something and still have to answer with a special code. */
  readonly code?: number;
  readonly result: Json;
  readonly invoke: ReadonlyArray<Invoke>;
};

export const reply = (result: Json = null, ...invoke: ReadonlyArray<Invoke>): Reply => ({
  result,
  invoke,
});

type Failure = GameError | Schema.SchemaError;

/** One request the game can make, named by the class and method it sends. */
export type GameCall<R> = {
  readonly name: string;
  readonly run: (params: ReadonlyArray<unknown>) => Effect.Effect<Reply, Failure, R>;
};

/** The player's own row, locked until the transaction ends. */
export class LockedPlayer extends Context.Service<LockedPlayer, Player>()(
  "@sslo/server/game/LockedPlayer",
) {}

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
    const loggedInAt = yield* (yield* Sessions).require(id, token);
    const decoded = yield* decode(input.slice(2));
    return yield* handle(decoded).pipe(Effect.provideService(CurrentPlayer, { id, loggedInAt }));
  });
  return { name, run };
};

/**
 * A call that changes what the player owns. Holding the player's row until the end makes their calls run one at a
 * time, so two purchases sent together cannot spend the same balance, and a failure undoes everything. At the end,
 * whatever the player did in it counts for their missions.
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
      const { id } = yield* CurrentPlayer;
      const deeds = yield* Ref.make<ReadonlyArray<Deed>>([]);
      const missions = yield* Missions;
      return yield* (yield* Players).exclusively(id, (player) =>
        handle(decoded).pipe(
          Effect.provideService(LockedPlayer, player),
          Effect.provideService(Deeds, deeds),
          Effect.tap(() => Effect.flatMap(Ref.get(deeds), (done) => missions.record(id, done))),
        ),
      );
    }),
  );
