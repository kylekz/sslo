import { ok, type Handlers } from "../protocol";

export const platform: Handlers = {
  /** Unix time in milliseconds. The client converts it to Korean time itself. */
  "Platform.getTimestamp": () => ok(Date.now()),
  "Platform.getRegion": () => ok({ region: "KR", isStreaming: false }),
};
