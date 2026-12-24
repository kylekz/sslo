import { describeCause } from "@/lib/describe";
import { gameText, Name } from "@/lib/server/forms.server";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

describe("Texts for the game", () => {
  const read = Schema.decodeUnknownOption(Name);

  it("lose the spaces around them", () => {
    assert.deepStrictEqual(read(" Club Icarus "), read("Club Icarus"));
    assert.strictEqual(Schema.decodeUnknownSync(gameText(5))("  HeeJ  "), "HeeJ");
  });

  it("cannot be empty, too long, or formatting", () => {
    for (const text of ["", "   ", "a".repeat(31), "<b>Dall</b>"])
      assert.strictEqual(read(text)._tag, "None", text);
  });
});

describe("The balance history", () => {
  it("says what every change was for", () => {
    // Each reason that the server writes, see the calls of Wallet
    const reasons = [
      ["achievement", "attendance", "buyArtistPack", "buyHeadphone", "buyRhythmPoint"],
      [
        "buySpecialItem",
        "event",
        "grade",
        "league",
        "limited",
        "mail",
        "mission",
        "nickname",
        "pack",
      ],
      ["playtime", "refill", "sell", "slots", "starter", "upgrade"],
    ].flat();
    for (const name of reasons)
      assert.notStrictEqual(describeCause({ kind: "other", name, detail: "" }), name);
  });
});
