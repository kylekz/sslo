import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  AttendanceCalendar,
  Comeback,
  endAfterDays,
  ORIGINAL_COMEBACK,
  ORIGINAL_WELCOME,
  WelcomeCalendar,
} from "../src/calendars.ts";
import type { GameCatalog } from "../src/catalog.ts";
import { findCatalogChanges } from "../src/catalogChanges.ts";
import { findChanges } from "../src/changes.ts";
import { type EventRun, isClashing } from "../src/events.ts";
import { ORIGINAL_CONTENT } from "../src/GameContent.ts";
import { momentOf } from "../src/koreanDays.ts";
import { isShown, NewsBanner, WebAddress } from "../src/news.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import type { CalendarPrize } from "../src/prizes.ts";
import { EMPTY_CATALOG } from "./emptyCatalog.ts";

const DIAMONDS: CalendarPrize = { kind: "currency", currency: "diamond", quantity: 10 };
const text = (english: string) => ({ english, korean: null });
const calendar = (code: number, days: AttendanceCalendar["days"]): AttendanceCalendar => ({
  kind: "calendar",
  code,
  name: text(`Calendar ${code}`),
  description: text("Come back every day!"),
  help: text(""),
  days,
});
const RUN: EventRun = {
  id: 4,
  kind: "calendar",
  event: 1,
  startsAt: "2026-12-25T00:00",
  endsAt: "2027-01-05T00:00",
};

describe("A calendar", () => {
  const isCalendar = Schema.is(AttendanceCalendar);

  it("has up to 30 days with up to five gifts", () => {
    const days = (count: number, gifts: number) =>
      Array.from({ length: count }, () => Array.from({ length: gifts }, () => DIAMONDS));
    assert.isTrue(isCalendar(calendar(1, days(30, 5))));
    assert.isFalse(isCalendar(calendar(1, days(31, 1))));
    assert.isFalse(isCalendar(calendar(1, days(1, 6))));
    assert.isFalse(isCalendar(calendar(1, days(1, 0))));
    assert.isFalse(isCalendar(calendar(1, [])));
  });

  it("cannot give what the game would not show there", () => {
    const wallpaper = { kind: "background", code: 1012 };
    assert.isFalse(isCalendar({ ...calendar(1, []), days: [[wallpaper]] }));
    const { gifts } = ORIGINAL_COMEBACK;
    assert.isFalse(
      Schema.is(Comeback)({ ...ORIGINAL_COMEBACK, gifts: [...gifts.slice(1), wallpaper] }),
    );
  });

  it("is alone, whatever else is on", () => {
    assert.isTrue(isClashing(RUN, { ...RUN, id: 5, event: 2 }));
    assert.isFalse(isClashing(RUN, { ...RUN, id: 5, kind: "star_pass" }));
    assert.isFalse(
      isClashing(RUN, { ...RUN, id: 5, startsAt: RUN.endsAt, endsAt: "2027-02-01T00:00" }),
    );
  });

  it("waits if a day has something that players do not have", () => {
    const cards: CalendarPrize = {
      kind: "single_cards",
      pool: { kind: "theme", theme: 7, artist: null },
      grade: 1,
      isPrism: false,
      quantity: 1,
    };
    const draft = { ...EMPTY_CATALOG, events: [calendar(1, [[DIAMONDS], [DIAMONDS, cards]])] };
    const { catalog, waiting } = nextCatalog(draft, EMPTY_CATALOG, new Set(), [RUN], 0);
    assert.deepStrictEqual(catalog.events, []);
    assert.deepStrictEqual(waiting, [{ kind: "event", name: "Calendar 1", parts: ["Day 2"] }]);
  });
});

describe("Gifts for new and returning players", () => {
  it("are off until somebody switches them on", () => {
    assert.isFalse(ORIGINAL_CONTENT.welcome.isOn);
    assert.isFalse(ORIGINAL_CONTENT.comeback.isOn);
    const welcome = { ...ORIGINAL_WELCOME, isOn: true };
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, { ...ORIGINAL_CONTENT, welcome }), [
      { kind: "welcome", from: ORIGINAL_WELCOME, to: welcome },
    ]);
    const comeback = { ...ORIGINAL_COMEBACK, daysAway: 60 };
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, { ...ORIGINAL_CONTENT, comeback }), [
      { kind: "comeback", from: ORIGINAL_COMEBACK, to: comeback },
    ]);
  });

  it("leave enough days for all gifts", () => {
    const isWelcome = Schema.is(WelcomeCalendar);
    assert.isTrue(isWelcome({ ...ORIGINAL_WELCOME, lasts: 7 }));
    assert.isFalse(isWelcome({ ...ORIGINAL_WELCOME, lasts: 6 }));
  });

  it("end at midnight in Korea", () => {
    const late = new Date(momentOf("2026-12-25T23:59"));
    assert.strictEqual(endAfterDays(late, 14), momentOf("2027-01-08T00:00"));
    assert.strictEqual(
      endAfterDays(new Date(late.getTime() + 60_000), 1),
      momentOf("2026-12-27T00:00"),
    );
  });
});

describe("News", () => {
  const banner = (changed: Partial<NewsBanner> = {}): NewsBanner => ({
    code: 1,
    name: "Christmas",
    picture: "/banner.png",
    eventPicture: null,
    language: "all",
    link: { kind: "event", run: RUN.id },
    times: { kind: "event" },
    ...changed,
  });

  it("follow the event that they lead to", () => {
    const at = (minute: string, runs = [RUN]) => isShown(banner(), runs, momentOf(minute));
    assert.isFalse(at("2026-12-24T23:59"));
    assert.isTrue(at("2026-12-25T00:00"));
    assert.isFalse(at("2027-01-05T00:00"));
    assert.isTrue(at("2027-01-05T00:00", [{ ...RUN, endsAt: "2027-01-06T00:00" }]));
    assert.isFalse(at("2026-12-26T00:00", []));
  });

  it("need dates of their own without an event", () => {
    const isBanner = Schema.is(NewsBanner);
    const dates = {
      kind: "dates",
      startsAt: "2026-12-25T00:00",
      endsAt: "2026-12-26T00:00",
    } as const;
    assert.isTrue(isBanner(banner()));
    assert.isTrue(isBanner(banner({ link: { kind: "none" }, times: dates })));
    assert.isFalse(isBanner(banner({ link: { kind: "none" } })));
    assert.isFalse(isBanner(banner({ times: { ...dates, endsAt: dates.startsAt } })));
  });

  it("only open addresses that the game leaves as they are", () => {
    const isAddress = Schema.is(WebAddress);
    for (const address of [
      "https://example.com",
      "https://www.example.com/page?id=1&lang=en#top",
      "https://example.com:8443/a/b.html",
    ])
      assert.isTrue(isAddress(address), address);
    for (const address of [
      "http://example.com",
      "https://localhost",
      "https://name:password@example.com",
      "https://example.com/a%20b",
      "https://example.com/a b",
      "https://example.com\nhttps://other.com",
      "javascript:alert(1)",
      "ss://superstar",
    ])
      assert.isFalse(isAddress(address), address);
  });

  it("wait until players can go where they lead", () => {
    const draft: GameCatalog = {
      ...EMPTY_CATALOG,
      events: [calendar(1, [[DIAMONDS]])],
      news: [
        banner(),
        banner({
          code: 2,
          name: "Hidden",
          link: { kind: "songs", songs: { kind: "song", song: 9 } },
        }),
      ],
    };
    const next = (runs: ReadonlyArray<EventRun>) =>
      nextCatalog(draft, EMPTY_CATALOG, new Set(), runs, 0);
    const { catalog, waiting } = next([RUN]);
    assert.deepStrictEqual(catalog.news, [banner()]);
    assert.deepStrictEqual(waiting, [{ kind: "news", name: "Hidden" }]);
    assert.deepStrictEqual(findCatalogChanges(EMPTY_CATALOG, catalog), [
      { kind: "item_added", item: "news", name: "Christmas" },
    ]);
    assert.deepStrictEqual(next([]).catalog.news, []);
  });
});
