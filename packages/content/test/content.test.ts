import { assert, describe, it } from "@effect/vitest";
import { findChanges } from "../src/changes.ts";
import {
  customCardCode,
  customPictureHash,
  customPicturePath,
  FIRST_CUSTOM_THEME,
} from "../src/customThemes.ts";
import {
  type GameContent,
  isOverlapping,
  ORIGINAL_CONTENT,
  termsOf,
  withTerms,
} from "../src/GameContent.ts";
import { addDays, dayAt, daysBetween, startOfDay } from "../src/koreanDays.ts";
import { packOffers } from "../src/offers.ts";

const theme = (id: number, startsOn: string, endsOn: string) => ({
  id,
  release: 1002,
  startsOn,
  endsOn,
});

describe("Korean days", () => {
  it("begin nine hours before the day does in London", () => {
    assert.strictEqual(startOfDay("2026-12-28"), Date.UTC(2026, 11, 27, 15));
    assert.strictEqual(dayAt(Date.UTC(2026, 11, 27, 14, 59)), "2026-12-27");
    assert.strictEqual(dayAt(Date.UTC(2026, 11, 27, 15)), "2026-12-28");
    assert.strictEqual(addDays("2026-12-28", 7), "2027-01-04");
    assert.strictEqual(daysBetween("2026-12-28", "2027-01-04"), 7);
  });
});

describe("Custom themes", () => {
  it("get card numbers that never meet", () => {
    const codes = [FIRST_CUSTOM_THEME, FIRST_CUSTOM_THEME + 1].flatMap((theme) =>
      Array.from({ length: 12 }, (_, position) => [
        customCardCode(theme, position, false),
        customCardCode(theme, position, true),
      ]).flat(),
    );
    assert.strictEqual(new Set(codes).size, 48);
  });

  it("only take the names of uploaded pictures", () => {
    const hash = "0a".repeat(32);
    assert.strictEqual(customPictureHash(customPicturePath(hash)), hash);
    assert.strictEqual(customPictureHash(`/custom/${hash}_enUS.png`), hash);
    assert.isUndefined(customPictureHash("/resources/images/card/a.png"));
    assert.isUndefined(customPictureHash(`/custom/../${hash}.png`));
  });
});

describe("Schedule", () => {
  it("lets one theme start on the day another ends", () => {
    const first = theme(1, "2026-12-21", "2026-12-28");
    assert.isFalse(isOverlapping(first, theme(2, "2026-12-28", "2027-01-04")));
    assert.isTrue(isOverlapping(first, theme(2, "2026-12-27", "2027-01-04")));
  });

  it("gives every theme two offers that the game can store in 16 bits", () => {
    const content: GameContent = {
      ...ORIGINAL_CONTENT,
      themes: [theme(1, "2026-12-21", "2026-12-28"), theme(11_383, "2027-01-04", "2027-01-11")],
    };
    const codes = packOffers(content).map(({ code }) => code);
    assert.deepStrictEqual(codes, [10_002, 10_003, 32_766, 32_767]);
  });
});

describe("Changes", () => {
  const key = { kind: "headphones", code: 3 } as const;
  const original = { price: 30, isOnSale: true };

  it("name what differs, and nothing if a price is back to the original", () => {
    const cheaper = withTerms(ORIGINAL_CONTENT, key, { price: 20, isOnSale: true }, original);
    assert.deepStrictEqual(termsOf(cheaper, key, original).price, 20);
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, cheaper), [
      { kind: "product", product: key, from: null, to: { price: 20, isOnSale: true } },
    ]);
    const restored = withTerms(cheaper, key, original, original);
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, restored), []);
  });

  it("tell a new theme from one that moved or went", () => {
    const from = {
      ...ORIGINAL_CONTENT,
      themes: [theme(1, "2026-12-21", "2026-12-28"), theme(2, "2026-12-28", "2027-01-04")],
    };
    const to = {
      ...ORIGINAL_CONTENT,
      themes: [theme(2, "2026-12-28", "2027-01-11"), theme(3, "2027-01-11", "2027-01-18")],
      songRewards: { diamonds: 5, songsPerDay: 10, threeStarBonus: 10 },
    };
    const kinds = findChanges(from, to).map(({ kind }) => kind);
    assert.deepStrictEqual(kinds, ["theme_removed", "theme_moved", "theme_added", "song_rewards"]);
  });
});
