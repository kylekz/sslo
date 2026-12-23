import { Context, Effect, Ref } from "effect";
import type { Json } from "../json.ts";
import type { Invoke } from "./GameCall.ts";

/**
 * Collects messages for the client while a call runs. Any service can add one, such as mission progress, without the
 * call itself having to know about it. They are sent with the reply, and dropped if the call fails.
 */
export class Pushes extends Context.Service<Pushes, Ref.Ref<ReadonlyArray<Invoke>>>()(
  "@sslo/server/game/Pushes",
) {}

export const push = (
  method: string,
  ...params: ReadonlyArray<Json>
): Effect.Effect<void, never, Pushes> =>
  Effect.flatMap(Pushes, (pushes) => Ref.update(pushes, (sent) => [...sent, { method, params }]));
