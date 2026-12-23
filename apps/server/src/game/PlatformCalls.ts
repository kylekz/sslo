import { Clock, Effect, Schema } from "effect";
import { LiveTables } from "../content/LiveTables.ts";
import { publicCall, reply } from "./GameCall.ts";

export const platformCalls = [
  /** Unix time in milliseconds. The client converts it to Korean time itself. */
  publicCall("Platform.getTimestamp", [], () =>
    Effect.map(Clock.currentTimeMillis, (now) => reply(now)),
  ),

  publicCall("Platform.getRegion", [], () =>
    Effect.succeed(reply({ region: "KR", isStreaming: false })),
  ),

  /** An empty reply tells the client that the tables it already has are current. */
  publicCall("Platform.checkAssetBundle", [Schema.Int], ([installed]) =>
    Effect.gen(function* () {
      const assetContext = yield* (yield* LiveTables).assetContext;
      return reply(installed === assetContext.version ? null : assetContext);
    }),
  ),

  publicCall("Promotion.getNoticePopupData", [], () => Effect.succeed(reply([]))),
  publicCall("Promotion.getGMEventInfo", [], () =>
    Effect.succeed(reply({ gmEventList: [], version: 0 })),
  ),
  publicCall("Account.changeADID", [], () => Effect.succeed(reply())),
];
