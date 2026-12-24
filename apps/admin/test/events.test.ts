import { ActivityLog } from "@/lib/server/activityLog.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { type EventDesign, EventLibrary } from "@/lib/server/eventLibrary.server";
import { assert, layer } from "@effect/vitest";
import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import { FIRST_NEW_EVENT } from "@sslo/content/events";
import { Database } from "@sslo/database/Database";
import { collectingEvents, contentDraft } from "@sslo/database/schema";
import { sql } from "drizzle-orm";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { addAdmin, png, reasonOf, TestPanel } from "./TestPanel.ts";

const text = (english: string) => ({ english, korean: null });
const DESIGN: EventDesign = {
  name: text("Moon Collecting"),
  item: { english: "Moon", korean: "달" },
  description: text("Collect moons! {period}"),
  help: text("{period}"),
  normalBox: ORIGINAL_BOXES.normal,
  premiumBox: ORIGINAL_BOXES.premium,
};
const PICTURES = {
  itemPicture: png("eventItem", 1),
  background: png("eventBackground", 2),
  banner: png("eventBanner", 3),
};

const CANDLES = 2;
/** The first event of the original game, which has no banner. */
const FIREWORKS = 0;

const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const { normal, premium } = ORIGINAL_BOXES;
  yield* db.insert(collectingEvents).values(
    [FIREWORKS, CANDLES].map((code) => ({
      code,
      name: `Event ${code}`,
      item: "Item",
      description: "{period}",
      help: "{period}",
      itemPicture: "/item.png",
      background: "/background.png",
      banner: code === CANDLES ? "/banner.png" : null,
      normalPrice: normal.price,
      normalContents: normal.contents,
      premiumPrice: premium.price,
      premiumDiamonds: premium.diamonds,
      premiumHours: premium.hours,
      premiumPerDay: premium.perDay,
      premiumContents: premium.contents,
    })),
  );
});

const christmas = { startsAt: "2026-12-25T14:00", endsAt: "2027-01-05T14:00" };
const newYear = { startsAt: "2027-01-05T14:00", endsAt: "2027-01-19T14:00" };
const candles = { kind: "collecting", event: CANDLES } as const;

layer(TestPanel)("Events", (it) => {
  it.effect("wait in the draft with their dates until they are published", () =>
    Effect.gen(function* () {
      yield* addOriginals;
      const editor = yield* ContentEditor;
      const draft = yield* Draft;
      const mina = yield* addAdmin("Mina");
      assert.deepStrictEqual((yield* editor.read()).changes, []);

      yield* editor.addEvent(mina, { ...candles, ...christmas });
      const before = yield* editor.read();
      assert.deepStrictEqual(before.live.events, []);
      assert.deepStrictEqual(before.changes, [
        { kind: "event_scheduled", run: { id: 1, ...candles, ...christmas } },
      ]);
      yield* editor.publish(mina, before.version);

      const { live, changes } = yield* editor.read();
      assert.deepStrictEqual(live.events, [{ id: 1, ...candles, ...christmas }]);
      assert.deepStrictEqual(changes, []);
      // The other event never ran, so players do not get it
      const published = (yield* draft.live).catalog.events;
      assert.deepStrictEqual(
        published.map(({ code, banner }) => ({ code, banner })),
        [{ code: CANDLES, banner: "/banner.png" }],
      );
    }),
  );

  it.effect("never run at the same time, and never use an ID again", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const theo = yield* addAdmin("Theo");
      const early = { ...newYear, startsAt: "2027-01-05T13:59" };
      const add = (times: typeof christmas) => editor.addEvent(theo, { ...candles, ...times });
      assert.strictEqual(yield* reasonOf(add(early)), "event_clashes");
      yield* add(newYear);
      assert.strictEqual(yield* reasonOf(editor.moveEvent(theo, 2, early)), "event_clashes");
      assert.strictEqual(yield* reasonOf(editor.moveEvent(theo, 9, newYear)), "not_on_schedule");
      yield* editor.moveEvent(theo, 2, { ...newYear, endsAt: "2027-01-26T14:00" });

      const { version } = yield* editor.read();
      yield* editor.discard(theo, version);
      yield* add(newYear);
      const { draft } = yield* editor.read();
      assert.deepStrictEqual(
        draft.events.map(({ id }) => id),
        [1, 3],
      );
      yield* editor.removeEvent(theo, 3);
    }),
  );

  it.effect("need a banner before they can run", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* EventLibrary;
      const admin = yield* addAdmin("Artist");
      const run = editor.addEvent(admin, { kind: "collecting", event: FIREWORKS, ...newYear });
      assert.strictEqual(yield* reasonOf(run), "no_banner");
      yield* library.change(admin, FIREWORKS, DESIGN, { banner: PICTURES.banner });
      const changed = yield* library.find(FIREWORKS);
      assert.strictEqual(changed?.itemPicture, "/pictures/item.png");
      assert.match(changed?.banner ?? "", /^\/pictures\/custom\/[0-9a-f]{64}_enUS\.png$/);
      yield* run;
      yield* editor.removeEvent(admin, 4);
    }),
  );

  it.effect("can be new, and deleted as long as they never ran", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* EventLibrary;
      const admin = yield* addAdmin("Maker");
      const code = yield* library.create(admin, DESIGN, PICTURES);
      assert.strictEqual(code, FIRST_NEW_EVENT);
      const { canDelete, name, item, normalBox } = (yield* library.find(code)) ?? {};
      assert.deepStrictEqual(
        { canDelete, name, item, normalBox },
        { canDelete: true, name: DESIGN.name, item: DESIGN.item, normalBox: DESIGN.normalBox },
      );
      const wrong = { ...PICTURES, banner: PICTURES.background };
      assert.strictEqual(
        yield* reasonOf(library.change(admin, code, DESIGN, wrong)),
        "unusable_picture",
      );

      yield* editor.addEvent(admin, { kind: "collecting", event: code, ...newYear });
      assert.strictEqual(yield* reasonOf(library.remove(admin, code)), "event_is_used");
      const { draft } = yield* editor.read();
      yield* editor.removeEvent(admin, draft.lastEventId);
      yield* TestClock.adjust("1 minute");
      yield* library.remove(admin, code);
      assert.isUndefined(yield* library.find(code));
      // The game's files are not in the panel, so the original ones could never come back
      assert.strictEqual(yield* reasonOf(library.remove(admin, FIREWORKS)), "event_is_used");

      const { entries } = yield* (yield* ActivityLog).list({ kind: "catalog_changed" });
      assert.deepInclude(entries[0]?.action, {
        change: "deleted",
        subject: "event",
        name: "Moon Collecting",
      });
    }),
  );

  it.effect("show up as changed when the schedule already has them", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* EventLibrary;
      const admin = yield* addAdmin("Editor");
      const cheap = { ...DESIGN, normalBox: { ...DESIGN.normalBox, price: 7 } };
      yield* library.change(admin, CANDLES, cheap, {});
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "event_changed", name: "Moon Collecting" },
      ]);
    }),
  );

  it.effect("are missing in drafts from before there were any", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Early");
      yield* db.execute(
        sql`update ${contentDraft} set content = content - 'events' - 'lastEventId'`,
      );
      assert.deepStrictEqual((yield* editor.read()).draft.events, []);
      yield* editor.addEvent(admin, { ...candles, ...christmas });
      assert.strictEqual((yield* editor.read()).draft.events[0]?.id, 1);
    }),
  );
});
