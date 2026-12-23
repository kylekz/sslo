import { z } from "zod";
import { assetContext } from "../assets";
import { ok, route, type Handlers } from "../protocol";

export const platform: Handlers = {
  /** Unix time in milliseconds. The client converts it to Korean time itself. */
  "Platform.getTimestamp": () => ok(Date.now()),
  "Platform.getRegion": () => ok({ region: "KR", isStreaming: false }),
  /** An empty reply tells the client that the tables it already has are current. */
  "Platform.checkAssetBundle": route(z.tuple([z.number()]), ([installed]) =>
    ok(installed === assetContext.version ? null : assetContext),
  ),
};
