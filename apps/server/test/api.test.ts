import { assert, describe, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { gameCalls } from "../src/gameCalls.ts";

const DOCUMENT = readFileSync(new URL("../../../docs/api.md", import.meta.url), "utf8");

describe("docs/api.md", () => {
  it("says for every call whether the server answers it", () => {
    // Call, parameters, when it is sent, our answer, more
    const rows = [...DOCUMENT.matchAll(/^\| `(\w+\.\w+)` +\|.*\| ([^|]+?) +\|[^|]*\|$/gm)].map(
      ([, name = "", answer]) => ({ name, isAnswered: answer !== "**No**" }),
    );
    assert.strictEqual(new Set(rows.map(({ name }) => name)).size, rows.length);
    assert.deepStrictEqual(
      rows.flatMap(({ name, isAnswered }) => (isAnswered ? [name] : [])).toSorted(),
      gameCalls.map(({ name }) => name).toSorted(),
    );
    assert.isAbove(rows.length, gameCalls.length);
  });
});
