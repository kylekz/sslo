import { changeLevels, weeksOf } from "@/lib/passes";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { Pictures } from "@/lib/server/pictures.server";
import { type StarPassDesign, StarPassLibrary } from "@/lib/server/starPassLibrary.server";
import { assert, describe, it, layer } from "@effect/vitest";
import { FIRST_NEW_EVENT } from "@sslo/content/events";
import { FIRST_NEW_MISSION } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import { type PassLevel, passMissions } from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";
import { Effect } from "effect";
import { addAdmin, png, reasonOf, TestPanel } from "./TestPanel.ts";

const text = (english: string) => ({ english, korean: null });
const diamonds = (quantity: number): Prize => ({
  kind: "currency",
  currency: "diamond",
  quantity,
});
const level = (points: number, changed: Partial<PassLevel> = {}): PassLevel => ({
  points,
  free: diamonds(1),
  premium: diamonds(2),
  preview: null,
  ...changed,
});

describe("Changing many levels", () => {
  const levels = Array.from({ length: 6 }, () => level(10));
  const pointsOf = (all: ReadonlyArray<PassLevel>) => all.map(({ points }) => points);

  it("raises the points step by step, only where it should", () => {
    const steps = { kind: "points", first: 30, more: 20, after: 2 } as const;
    assert.deepStrictEqual(
      pointsOf(changeLevels(levels, { ...steps, from: 1, to: 6 })),
      [30, 30, 50, 50, 70, 70],
    );
    assert.deepStrictEqual(
      pointsOf(changeLevels(levels, { ...steps, from: 3, to: 5 })),
      [10, 10, 30, 30, 50, 10],
    );
  });

  it("gives the same reward to some levels, and leaves the others alone", () => {
    const range = { from: 2, to: 6, every: 2 };
    const free = changeLevels(levels, { kind: "free", ...range, prize: null });
    assert.deepStrictEqual(
      free.map((changed) => changed.free === null),
      [false, true, false, true, false, true],
    );
    const premium = changeLevels(levels, { kind: "premium", ...range, prize: diamonds(9) });
    assert.deepStrictEqual(premium[1], level(10, { premium: diamonds(9) }));
    assert.deepStrictEqual(premium[2], levels[2]);
  });

  it("adds levels like the last one, without its picture, or cuts off the end", () => {
    const some = [level(1), level(2, { preview: "/best.png" })];
    const more = changeLevels(some, { kind: "count", count: 4 });
    assert.deepStrictEqual(pointsOf(more), [1, 2, 2, 2]);
    assert.deepStrictEqual(
      more.map(({ preview }) => preview),
      [null, "/best.png", null, null],
    );
    assert.deepStrictEqual(pointsOf(changeLevels(more, { kind: "count", count: 2 })), [1, 2]);
  });

  it("copies the levels of another pass, or only a part of them", () => {
    const source = [level(70, { free: null }), level(80)];
    const some = [level(1), level(2), level(3)];
    const copy = (what: "all" | "points" | "rewards") =>
      changeLevels(some, { kind: "copy", source, what });
    assert.deepStrictEqual(copy("all"), source);
    assert.deepStrictEqual(copy("points"), [level(70), level(80), level(3)]);
    assert.deepStrictEqual(copy("rewards"), [level(1, { free: null }), level(2), level(3)]);
  });

  it("tells which level missions can reach after each week", () => {
    const day = [{ points: 10 }];
    const pass = {
      levels: [level(100), level(100), level(100)],
      daily: Array.from({ length: 7 }, () => day),
      weekly: [[{ points: 40 }]],
    };
    assert.deepStrictEqual(
      weeksOf(pass).map(({ points, level: reached }) => [points, reached]),
      [
        [110, 2],
        [180, 2],
        [250, 3],
        [320, 3],
      ],
    );
  });
});

const mission = (code: number | null, words: string) => ({
  code,
  title: text("Song Clear"),
  text: text(words),
  goal: NEW_GOALS.songs,
  points: 50,
  link: null,
});

const design = Effect.gen(function* () {
  const pictures = yield* Pictures;
  const banner = yield* pictures.save("eventBanner", png("eventBanner", 1));
  const preview = yield* pictures.save("passPreview", png("passPreview", 2));
  return {
    name: { english: "Moon Star Pass", korean: "달" },
    help: text("{period}"),
    banner,
    preview,
    shopPicture: null,
    levelPrice: 100,
    premiumPrice: 1_000,
    levels: [level(30), level(40, { free: null, preview }), level(50)],
    daily: [[mission(null, "Sunday")], [], [], [], [], [], [mission(null, "Saturday")]],
    weekly: [[mission(null, "One")], [mission(null, "Two"), mission(null, "Three")]],
  } satisfies StarPassDesign;
}).pipe(Effect.orDie);

const wordsAndCodes = (pass: Parameters<typeof passMissions<StarPassMission>>[0] | undefined) =>
  pass === undefined
    ? []
    : passMissions(pass).map(({ mission: { code, text: words } }) => [code, words.english]);
type StarPassMission = StarPassDesign["daily"][number][number];

const JANUARY = { startsAt: "2027-01-05T14:00", endsAt: "2027-01-19T14:00" };

layer(TestPanel)("Star passes in the panel", (it) => {
  it.effect("keep the numbers of missions, and never give one twice", () =>
    Effect.gen(function* () {
      const library = yield* StarPassLibrary;
      const admin = yield* addAdmin("Maker");
      const first = yield* design;
      const code = yield* library.create(admin, first);
      assert.strictEqual(code, FIRST_NEW_EVENT);
      const created = yield* library.find(code);
      assert.deepInclude(created, {
        canDelete: true,
        name: first.name,
        levels: first.levels,
        shopPicture: null,
      });
      assert.deepStrictEqual(wordsAndCodes(created), [
        [FIRST_NEW_MISSION, "Sunday"],
        [FIRST_NEW_MISSION + 1, "Saturday"],
        [FIRST_NEW_MISSION + 2, "One"],
        [FIRST_NEW_MISSION + 3, "Two"],
        [FIRST_NEW_MISSION + 4, "Three"],
      ]);

      // Progress belongs to the number, so a mission takes it along to another day
      if (created === undefined) return assert.fail("the pass is there");
      const [sunday = [], ...others] = created.daily;
      yield* library.change(admin, code, {
        ...created,
        levels: created.levels.slice(0, 2),
        daily: [[mission(null, "New")], ...others.with(0, sunday)],
        weekly: [created.weekly[1] ?? []],
      });
      const changed = yield* library.find(code);
      assert.strictEqual(changed?.levels.length, 2);
      assert.deepStrictEqual(wordsAndCodes(changed), [
        [FIRST_NEW_MISSION + 5, "New"],
        [FIRST_NEW_MISSION, "Sunday"],
        [FIRST_NEW_MISSION + 1, "Saturday"],
        [FIRST_NEW_MISSION + 3, "Two"],
        [FIRST_NEW_MISSION + 4, "Three"],
      ]);

      // A copy gets missions of its own
      if (changed === undefined) return assert.fail("the pass is there");
      const copy = yield* library.create(admin, changed);
      assert.deepStrictEqual(
        wordsAndCodes(yield* library.find(copy)).map(([number]) => number),
        Array.from({ length: 5 }, (_, index) => FIRST_NEW_MISSION + 6 + index),
      );
      assert.deepStrictEqual(wordsAndCodes(yield* library.find(code)), wordsAndCodes(changed));
      yield* library.remove(admin, copy);
      assert.isUndefined(yield* library.find(copy));
    }),
  );

  it.effect("need pictures that the game can show", () =>
    Effect.gen(function* () {
      const library = yield* StarPassLibrary;
      const admin = yield* addAdmin("Painter");
      const complete = yield* design;
      for (const broken of [
        { banner: "/missing.png" },
        { preview: "/missing.png" },
        { shopPicture: "/missing.png" },
        { levels: [level(1, { preview: "/missing.png" }), level(1)] },
      ])
        assert.strictEqual(
          yield* reasonOf(library.create(admin, { ...complete, ...broken })),
          "unusable_picture",
        );
    }),
  );

  it.effect("run next to others, but not twice at once", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* StarPassLibrary;
      const admin = yield* addAdmin("Planner");
      const other = yield* library.create(admin, yield* design);
      const run = { kind: "star_pass", ...JANUARY } as const;
      yield* editor.addEvent(admin, { ...run, event: FIRST_NEW_EVENT });
      yield* editor.addEvent(admin, { ...run, event: other });
      const again = editor.addEvent(admin, { ...run, event: other });
      assert.strictEqual(yield* reasonOf(again), "event_is_on");
      assert.strictEqual(yield* reasonOf(library.remove(admin, other)), "event_is_used");

      // The browser draws what is missing for the shop, but not over a picture that is there
      const pictures = yield* Pictures;
      yield* library.putShopPicture(other, png("shopPack", 3));
      yield* library.putShopPicture(other, png("shopPack", 4));
      const drawn = yield* pictures.save("shopPack", png("shopPack", 3));
      assert.strictEqual((yield* library.find(other))?.shopPicture, drawn);
      const [summary] = yield* library.list();
      assert.deepInclude(summary, { code: other, shopPictureFrom: null, missions: 5 });

      const { version, waiting } = yield* editor.read();
      assert.deepStrictEqual(waiting, []);
      yield* editor.publish(admin, version);
      const { catalog } = yield* (yield* Draft).live;
      assert.deepStrictEqual(
        catalog.events.map(({ kind, code }) => [kind, code]),
        [
          ["star_pass", FIRST_NEW_EVENT],
          ["star_pass", other],
        ],
      );
    }),
  );

  it.effect("wait while a mission or a reward names something that players do not have", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* StarPassLibrary;
      const admin = yield* addAdmin("Early");
      const before = yield* library.find(FIRST_NEW_EVENT);
      if (before === undefined) return assert.fail("the pass is there");
      const [first = level(30), ...others] = before.levels;
      const card = (theme: number): Prize => ({
        kind: "single_cards",
        pool: { kind: "theme", theme, artist: null },
        grade: 0,
        isPrism: false,
        quantity: 1,
      });
      yield* library.change(admin, FIRST_NEW_EVENT, {
        ...before,
        levels: [first, ...others.with(0, level(40, { premium: card(99) }))],
      });
      const { waiting, changes } = yield* editor.read();
      assert.deepStrictEqual(waiting, [
        { kind: "event", name: "Moon Star Pass", parts: ["Level 2"] },
      ]);
      assert.deepStrictEqual(changes, []);
      yield* library.change(admin, FIRST_NEW_EVENT, { ...before, premiumPrice: 500 });
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "event_changed", name: "Moon Star Pass" },
      ]);
    }),
  );
});
