import { changeDays } from "@/lib/calendars";
import { ActivityLog } from "@/lib/server/activityLog.server";
import { type CalendarDesign, CalendarLibrary } from "@/lib/server/calendarLibrary.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { NewsLibrary } from "@/lib/server/newsLibrary.server";
import { Pictures } from "@/lib/server/pictures.server";
import { assert, describe, it, layer } from "@effect/vitest";
import { ORIGINAL_COMEBACK, ORIGINAL_WELCOME } from "@sslo/content/calendars";
import { FIRST_NEW_EVENT } from "@sslo/content/events";
import type { CalendarPrize } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { contentDraft } from "@sslo/database/schema";
import { sql } from "drizzle-orm";
import { Effect } from "effect";
import { addAdmin, HI_HIGH, png, reasonOf, TestPanel } from "./TestPanel.ts";

const text = (english: string) => ({ english, korean: null });
const diamonds = (quantity: number): CalendarPrize => ({
  kind: "currency",
  currency: "diamond",
  quantity,
});
const pack: CalendarPrize = {
  kind: "pack",
  pack: "premium",
  pool: { kind: "regular" },
  size: 10,
};

describe("Changing many days", () => {
  const days = Array.from({ length: 5 }, () => [diamonds(1)]);
  const gift = { kind: "gift", from: 2, to: 5, every: 1, more: 0, isExtra: false } as const;

  it("gives more on each day, only where it should", () => {
    const changed = changeDays(days, { ...gift, prize: diamonds(10), more: 5 });
    assert.deepStrictEqual(
      changed,
      [1, 10, 15, 20, 25].map((quantity) => [diamonds(quantity)]),
    );
  });

  it("adds something to some days, and leaves the others alone", () => {
    const changed = changeDays(days, { ...gift, every: 3, prize: pack, more: 5, isExtra: true });
    assert.deepStrictEqual(changed, [
      [diamonds(1)],
      [diamonds(1), pack],
      [diamonds(1)],
      [diamonds(1)],
      [diamonds(1), pack],
    ]);
  });

  it("adds days like the last one, or cuts off the end", () => {
    const more = changeDays([[diamonds(1)], [pack]], { kind: "count", count: 4 });
    assert.deepStrictEqual(more, [[diamonds(1)], [pack], [pack], [pack]]);
    assert.deepStrictEqual(changeDays(more, { kind: "count", count: 1 }), [[diamonds(1)]]);
  });
});

const DESIGN: CalendarDesign = {
  name: text("Winter Attendance"),
  description: text("Come back! {period}"),
  help: text("Every day."),
  days: [[diamonds(5)], [diamonds(10), pack]],
};
const WEEK = { startsAt: "2026-12-25T00:00", endsAt: "2027-01-01T00:00" };
const run = (event: number, times = WEEK) => ({ kind: "calendar", event, ...times }) as const;

layer(TestPanel)("Calendars", (it) => {
  it.effect("are made, changed and published with their run", () =>
    Effect.gen(function* () {
      const library = yield* CalendarLibrary;
      const editor = yield* ContentEditor;
      const draft = yield* Draft;
      const admin = yield* addAdmin("Mina");
      const code = yield* library.create(admin, DESIGN);
      assert.strictEqual(code, FIRST_NEW_EVENT);
      assert.deepStrictEqual(yield* library.find(code), {
        ...DESIGN,
        kind: "calendar",
        code,
        canDelete: true,
      });
      assert.deepStrictEqual(yield* library.list(), [
        { kind: "calendar", code, name: "Winter Attendance", isOriginal: false, days: 2 },
      ]);

      yield* editor.addEvent(admin, run(code));
      yield* editor.publish(admin, (yield* editor.read()).version);
      const days = [[diamonds(5)], [diamonds(10)], [pack]];
      yield* library.change(admin, code, { ...DESIGN, days });
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "event_changed", name: "Winter Attendance" },
      ]);
      const [published] = (yield* draft.live).catalog.events;
      assert.deepInclude(published, { kind: "calendar", days: DESIGN.days });
      assert.strictEqual(yield* reasonOf(library.remove(admin, code)), "event_is_used");
    }),
  );

  it.effect("are only on one after the other", () =>
    Effect.gen(function* () {
      const library = yield* CalendarLibrary;
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Theo");
      const code = yield* library.create(admin, DESIGN);
      const during = { startsAt: "2026-12-31T00:00", endsAt: "2027-01-05T00:00" };
      const reason = yield* reasonOf(editor.addEvent(admin, run(code, during)));
      assert.strictEqual(reason, "calendar_clashes");
      yield* editor.addEvent(admin, run(code, { ...during, startsAt: WEEK.endsAt }));
      const { draft } = yield* editor.read();
      yield* editor.removeEvent(admin, draft.lastEventId);
      yield* library.remove(admin, code);
      assert.isUndefined(yield* library.find(code));
    }),
  );

  it.effect("get their banner together with the run, or neither", () =>
    Effect.gen(function* () {
      const library = yield* CalendarLibrary;
      const editor = yield* ContentEditor;
      const news = yield* NewsLibrary;
      const admin = yield* addAdmin("Artist");
      const code = yield* library.create(admin, DESIGN);
      const pictures = yield* Pictures;
      const picture = yield* pictures.save("newsBanner", png("newsBanner", 1));
      const eventPicture = yield* pictures.save("newsEvent", png("newsEvent", 1));
      const later = { startsAt: "2027-02-01T00:00", endsAt: "2027-02-10T00:00" };
      const add = (path: string) =>
        editor.addEvent(admin, run(code, later), { name: "Winter", picture, eventPicture: path });

      const { draft: before } = yield* editor.read();
      assert.strictEqual(yield* reasonOf(add("/missing.png")), "unusable_picture");
      assert.deepStrictEqual((yield* editor.read()).draft.events, before.events);

      yield* add(eventPicture);
      const { draft } = yield* editor.read();
      const [banner] = yield* news.list();
      assert.deepInclude(banner, {
        name: "Winter",
        picture,
        eventPicture,
        language: "all",
        link: { kind: "event", run: draft.lastEventId },
        times: { kind: "event" },
        status: "released",
      });
      // Without its event, it has nowhere to go
      yield* editor.removeEvent(admin, draft.lastEventId);
      assert.deepStrictEqual((yield* editor.read()).waiting, [{ kind: "news", name: "Winter" }]);
      yield* news.remove(admin, banner?.code ?? 0);
    }),
  );
});

layer(TestPanel)("Gifts for new and returning players", (it) => {
  it.effect("are switched on in the draft", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Mina");
      const welcome = { ...ORIGINAL_WELCOME, isOn: true };
      const comeback = { ...ORIGINAL_COMEBACK, isOn: true, daysAway: 60 };
      yield* editor.savePlayerGifts(admin, { welcome });
      yield* editor.savePlayerGifts(admin, { comeback });
      const { live, changes } = yield* editor.read();
      assert.isFalse(live.welcome.isOn);
      assert.deepStrictEqual(changes, [
        { kind: "welcome", from: ORIGINAL_WELCOME, to: welcome },
        { kind: "comeback", from: ORIGINAL_COMEBACK, to: comeback },
      ]);
    }),
  );

  it.effect("only have what is in the game", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Theo");
      const save = (theme: number) =>
        editor.savePlayerGifts(admin, {
          welcome: {
            ...ORIGINAL_WELCOME,
            days: [[{ ...pack, pool: { kind: "theme", theme, artist: null } }]],
          },
        });
      assert.strictEqual(yield* reasonOf(save(9_999)), "unknown_prize");
      yield* save(HI_HIGH);
    }),
  );

  it.effect("are off in drafts from before there were any", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const editor = yield* ContentEditor;
      yield* db.execute(sql`update ${contentDraft} set content = content - 'welcome' - 'comeback'`);
      const { draft } = yield* editor.read();
      assert.deepStrictEqual(draft.welcome, ORIGINAL_WELCOME);
      assert.deepStrictEqual(draft.comeback, ORIGINAL_COMEBACK);
    }),
  );
});

layer(TestPanel)("News", (it) => {
  const DATES = { kind: "dates", ...WEEK } as const;

  it.effect("come first when they are new, and can move", () =>
    Effect.gen(function* () {
      const news = yield* NewsLibrary;
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Mina");
      const picture = yield* (yield* Pictures).save("newsBanner", png("newsBanner", 1));
      const design = (name: string) =>
        ({
          name,
          picture,
          eventPicture: null,
          language: "all",
          link: { kind: "none" },
          times: DATES,
        }) as const;
      const names = Effect.map(news.list(), (all) => all.map(({ name }) => name));
      for (const name of ["One", "Two", "Three"]) yield* news.save(admin, null, design(name));
      assert.deepStrictEqual(yield* names, ["Three", "Two", "One"]);
      const [three, two, one] = yield* news.list();
      yield* news.move(admin, three?.code ?? 0, 1);
      assert.deepStrictEqual(yield* names, ["Two", "Three", "One"]);
      yield* news.move(admin, one?.code ?? 0, -1);
      assert.deepStrictEqual(yield* names, ["Two", "One", "Three"]);
      // Nothing is above the first one
      yield* news.move(admin, two?.code ?? 0, -1);
      assert.deepStrictEqual(yield* names, ["Two", "One", "Three"]);

      yield* editor.publish(admin, (yield* editor.read()).version);
      yield* news.save(admin, one?.code ?? 0, {
        ...design("One again"),
        link: { kind: "web", address: "https://example.com" },
      });
      yield* news.remove(admin, two?.code ?? 0);
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "item_removed", item: "news", name: "Two" },
        { kind: "item_changed", item: "news", name: "One again" },
      ]);
      yield* editor.publish(admin, (yield* editor.read()).version);
      yield* news.move(admin, one?.code ?? 0, 1);
      // Also something to publish, although each banner is as before
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "news_order", names: ["Three", "One again"] },
      ]);
      const wrong = news.save(admin, null, { ...design("Four"), picture: "/missing.png" });
      assert.strictEqual(yield* reasonOf(wrong), "unusable_picture");

      const { entries } = yield* (yield* ActivityLog).list({ kind: "catalog_changed" });
      assert.isTrue(
        entries.some(
          ({ action }) => action.kind === "catalog_changed" && action.subject === "news",
        ),
      );
    }),
  );
});
