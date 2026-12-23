import { ok, type GameRequest, type GameResponse } from "./protocol";

type Handler = (params: unknown[]) => GameResponse;

const handlers = new Map<string, Handler>([
  /** Unix time in milliseconds. The client converts it to Korean time itself. */
  ["Platform.getTimestamp", () => ok(Date.now())],
  ["Platform.getRegion", () => ok({ region: "KR", isStreaming: false })],
]);

export function handle(call: GameRequest): GameResponse {
  const name = `${call.class}.${call.method}`;
  const handler = handlers.get(name);
  if (handler === undefined) {
    console.warn(`no handler for ${name}`);
    return ok(null);
  }
  return handler(call.params);
}
