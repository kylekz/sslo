import { Cause, Context, Effect, Layer, Metric, Ref, Schema } from "effect";
import type { Json } from "../json.ts";
import type { GameCall, Invoke } from "./GameCall.ts";
import { GameCode } from "./GameError.ts";
import { Pushes } from "./Pushes.ts";

export const GameRequest = Schema.Struct({
  class: Schema.String,
  method: Schema.String,
  params: Schema.Array(Schema.Unknown),
});

export type GameResponse = {
  readonly code: number;
  readonly result: Json;
  readonly invoke: ReadonlyArray<{
    readonly method: string;
    readonly params: ReadonlyArray<Json>;
  }>;
};

const failed = (code: number): GameResponse => ({ code, result: null, invoke: [] });

const calls = Metric.counter("game_calls", { description: "Game calls by name and result code" });

const make = <R>(all: ReadonlyArray<GameCall<R | Pushes>>) =>
  Effect.gen(function* () {
    const context = yield* Effect.context<R>();
    const byName = new Map(all.map((call) => [call.name, call]));

    const handle = Effect.fn("GameServer.handle")(function* (request: typeof GameRequest.Type) {
      const name = `${request.class}.${request.method}`;
      yield* Effect.annotateCurrentSpan("game.call", name);
      const call = byName.get(name);
      if (call === undefined) {
        yield* Effect.logWarning("The game made a call we do not support");
        return failed(GameCode.Generic);
      }
      const pushes = yield* Ref.make<ReadonlyArray<Invoke>>([]);
      return yield* call.run(request.params).pipe(
        Effect.zipWith(Ref.get(pushes), (reply, pushed): GameResponse => ({
          code: GameCode.Ok,
          ...reply,
          invoke: [...reply.invoke, ...pushed],
        })),
        Effect.provideService(Pushes, pushes),
        Effect.catchTags({
          GameError: (error) =>
            Effect.as(Effect.logInfo("Refused", error.reason), failed(error.code)),
          SchemaError: (error) =>
            Effect.as(
              Effect.logWarning("Unexpected parameters", error.message),
              failed(GameCode.Generic),
            ),
        }),
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.failCause(cause)
            : Effect.as(Effect.logError("Call crashed", cause), failed(GameCode.Generic)),
        ),
        Effect.tap(({ code }) =>
          Metric.update(Metric.withAttributes(calls, { call: name, code: `${code}` }), 1),
        ),
        Effect.tap(({ code }) => Effect.logInfo("Answered", { code })),
        Effect.annotateLogs({ call: name }),
        Effect.provide(context),
      );
    });

    return { handle };
  });

export class GameServer extends Context.Service<
  GameServer,
  { readonly handle: (request: typeof GameRequest.Type) => Effect.Effect<GameResponse> }
>()("@sslo/server/game/GameServer") {
  static readonly layer = <R>(all: ReadonlyArray<GameCall<R | Pushes>>) =>
    Layer.effect(GameServer, make(all));
}
