import { mock } from "bun:test";

/** The real tables are generated from game files that are not in the repository. */
mock.module("./assets", () => ({
  cardSlots: { 1001: "1001-heejin", 1002: "1001-hyunjin", 9001: "1001-heejin" },
  assetContext: { version: 1, context: {} },
}));
