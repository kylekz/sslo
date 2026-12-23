import { Code, fail, ok, playerCall, type GameRequest, type GameResponse, type Handlers } from "../protocol";
import { isSession } from "../sessions";
import { account } from "./account";
import { cards } from "./cards";
import { game } from "./game";
import { lobby } from "./lobby";
import { platform } from "./platform";
import { session } from "./session";

const handlers: Handlers = { ...platform, ...account, ...session, ...lobby, ...cards, ...game };

/** Calls the client makes without an account and token as its first two parameters. */
const PUBLIC = new Set([
  "Platform.getTimestamp",
  "Platform.getRegion",
  "Platform.checkAssetBundle",
  "Promotion.getNoticePopupData",
  "Promotion.getGMEventInfo",
  "Account.createAuthentication",
  "Account.createAccount",
  "Account.login",
  "Account.checkSNS",
  "Account.createSNSAccount",
  "Account.loginSNS",
  "Account.applyAccessToken",
  "Account.changeADID",
]);

function isAllowed(name: string, params: unknown[]): boolean {
  if (PUBLIC.has(name)) return true;
  const [accountId, token] = playerCall.parse(params);
  return token !== null && isSession(accountId, token);
}

export function handle(call: GameRequest): GameResponse {
  const name = `${call.class}.${call.method}`;
  if (!isAllowed(name, call.params)) return fail(Code.SessionExpired);
  const handler = handlers[name];
  if (handler === undefined) {
    console.warn(`no handler for ${name}`);
    return ok();
  }
  return handler(call.params);
}
