import { ok, type GameRequest, type GameResponse, type Handlers } from "../protocol";
import { account } from "./account";
import { lobby } from "./lobby";
import { platform } from "./platform";
import { session } from "./session";

const handlers: Handlers = { ...platform, ...account, ...session, ...lobby };

export function handle(call: GameRequest): GameResponse {
  const name = `${call.class}.${call.method}`;
  const handler = handlers[name];
  if (handler === undefined) {
    console.warn(`no handler for ${name}`);
    return ok();
  }
  return handler(call.params);
}
