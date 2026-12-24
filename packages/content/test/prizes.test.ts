import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { describePrize, Prize, type PrizeNames } from "../src/prizes.ts";

const names: PrizeNames = {
  theme: (code) => `theme ${code}`,
  group: (code) => `album ${code}`,
  artist: (code) => `artist ${code}`,
  background: (code) => `wallpaper ${code}`,
  profileSet: (code) => `set ${code}`,
};

const cards = { kind: "single_cards", grade: 2, isPrism: false, quantity: 2 } as const;

describe("Prizes", () => {
  it("are described in words", () => {
    const described: ReadonlyArray<readonly [Prize, string]> = [
      [{ kind: "currency", currency: "rhythm_point", quantity: 2500 }, "2,500 rhythm points"],
      [{ ...cards, pool: { kind: "regular" } }, "2 A cards"],
      [
        { ...cards, isPrism: true, quantity: 1, pool: { kind: "limited" } },
        "1 A prism card from limited themes",
      ],
      [{ ...cards, pool: { kind: "theme", theme: 3, artist: null } }, "2 A cards of theme 3"],
      [
        { ...cards, pool: { kind: "theme", theme: 3, artist: 1 } },
        "2 A cards of artist 1 from theme 3",
      ],
      [
        { kind: "pack", pack: "normal", pool: { kind: "artist", artist: 6 }, size: 5 },
        "a normal pack with 5 cards of artist 6",
      ],
      [{ kind: "power_ups", percent: 70, quantity: 1 }, "1 power-up card (70%)"],
      [{ kind: "card_choice", selector: 30_055 }, "a choice of 1 R prism card from limited themes"],
    ];
    for (const [prize, text] of described) assert.strictEqual(describePrize(prize, names), text);
  });

  it("cannot be something the game has no picture or grade for", () => {
    const isPrize = Schema.is(Prize);
    const pool = { kind: "regular" };
    assert.isTrue(isPrize({ kind: "pack", pack: "prism", pool, size: 30 }));
    assert.isFalse(isPrize({ kind: "pack", pack: "prism", pool, size: 7 }));
    assert.isFalse(isPrize({ kind: "power_ups", percent: 60, quantity: 1 }));
    assert.isFalse(isPrize({ ...cards, pool, grade: 5 }));
    assert.isFalse(isPrize({ ...cards, pool, quantity: 0 }));
    // A choice only works from a message, so a box cannot turn into one
    const choice = { kind: "card_choice", selector: 30_055 };
    assert.isFalse(isPrize({ kind: "box", options: [{ weight: 1, prize: choice }] }));
  });
});
