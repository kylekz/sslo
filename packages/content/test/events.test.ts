import { assert, describe, it } from "@effect/vitest";
import { describeBox, ORIGINAL_BOXES } from "../src/boxes.ts";
import type { GameCatalog } from "../src/catalog.ts";
import { findCatalogChanges } from "../src/catalogChanges.ts";
import { findChanges } from "../src/changes.ts";
import {
  type CollectingEvent,
  describePeriod,
  type EventRun,
  isClashing,
  isRunning,
} from "../src/events.ts";
import { ORIGINAL_CONTENT } from "../src/GameContent.ts";
import { minuteAt, momentOf } from "../src/koreanDays.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import type { BoxOption } from "../src/prizes.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";

const RUN: EventRun = {
  id: 1,
  kind: "collecting",
  event: 2,
  startsAt: "2026-12-25T14:00",
  endsAt: "2027-01-05T14:00",
};

const text = (english: string) => ({ english, korean: null });
const event = (code: number, name: string): CollectingEvent => ({
  kind: "collecting",
  code,
  name: text(name),
  item: text("Candle"),
  description: text(""),
  help: text(""),
  itemPicture: "/item.png",
  background: "/background.png",
  banner: "/banner.png",
  normalBox: ORIGINAL_BOXES.normal,
  premiumBox: ORIGINAL_BOXES.premium,
});

const catalog = (events: ReadonlyArray<CollectingEvent>): GameCatalog => ({
  artists: [],
  groups: [],
  edges: [],
  releases: [],
  songs: [],
  events,
  missions: ORIGINAL_MISSIONS,
});

describe("Runs of an event", () => {
  it("count by the time in Korea", () => {
    assert.strictEqual(momentOf(RUN.startsAt), Date.UTC(2026, 11, 25, 5));
    assert.strictEqual(minuteAt(Date.UTC(2026, 11, 25, 5)), RUN.startsAt);
    assert.isFalse(isRunning(RUN, momentOf(RUN.startsAt) - 1));
    assert.isTrue(isRunning(RUN, momentOf(RUN.startsAt)));
    assert.isTrue(isRunning(RUN, momentOf(RUN.endsAt) - 1));
    assert.isFalse(isRunning(RUN, momentOf(RUN.endsAt)));
  });

  it("clash unless one begins when the other ends", () => {
    const next = { ...RUN, startsAt: RUN.endsAt, endsAt: "2027-02-01T14:00" };
    assert.isFalse(isClashing(RUN, next));
    assert.isTrue(isClashing(RUN, { ...next, startsAt: "2027-01-05T13:59" }));
  });

  it("with missions only clash with the same event", () => {
    const missions = { ...RUN, id: 2, kind: "missions" } as const;
    assert.isFalse(isClashing(RUN, missions));
    assert.isFalse(isClashing(missions, { ...missions, id: 3, event: 7 }));
    assert.isTrue(isClashing(missions, { ...missions, id: 3 }));
  });

  it("name their days like the original game", () => {
    assert.deepStrictEqual(describePeriod(RUN), {
      english: "Dec 25 (Fri) ~ Jan 5 (Tue) 2 PM KST",
      korean: "12. 25. (금) ~ 1. 5. (화) 오후 2시까지",
    });
    assert.deepStrictEqual(describePeriod({ ...RUN, endsAt: "2027-01-05T00:30" }), {
      english: "Dec 25 (Fri) ~ Jan 5 (Tue) 12:30 AM KST",
      korean: "12. 25. (금) ~ 1. 5. (화) 오전 12시 30분까지",
    });
  });
});

describe("Changes of events", () => {
  it("are about the schedule, and about what is on it", () => {
    const planned = { ...ORIGINAL_CONTENT, events: [RUN], lastEventId: 1 };
    const moved = { ...RUN, endsAt: "2027-01-06T14:00" };
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, planned), [
      { kind: "event_scheduled", run: RUN },
    ]);
    assert.deepStrictEqual(findChanges(planned, { ...planned, events: [moved] }), [
      { kind: "event_rescheduled", from: RUN, to: moved },
    ]);
    assert.deepStrictEqual(findChanges(planned, ORIGINAL_CONTENT), [
      { kind: "event_unscheduled", run: RUN },
    ]);
  });

  it("leave out events that never run", () => {
    const draft = catalog([event(1, "Turkeys"), event(2, "Candles")]);
    const next = (live: GameCatalog, runs: ReadonlyArray<EventRun>, from = draft) =>
      nextCatalog(from, live, new Set(), runs, 0).catalog;
    assert.deepStrictEqual(next(catalog([]), []).events, []);
    const first = next(catalog([]), [RUN]);
    assert.deepStrictEqual(first.events, [event(2, "Candles")]);
    assert.deepStrictEqual(findCatalogChanges(catalog([]), first), []);

    const renamed = catalog([event(1, "Geese"), event(2, "Christmas candles")]);
    assert.deepStrictEqual(findCatalogChanges(first, next(first, [RUN], renamed)), [
      { kind: "event_changed", name: "Christmas candles" },
    ]);
    // What comes back from the database can have its columns in another order
    const { kind, ...columns } = event(2, "Candles");
    const stored = catalog([{ ...columns, kind }]);
    assert.deepStrictEqual(findCatalogChanges(first, next(first, [RUN], stored)), []);
  });
});

describe("The contents of a box", () => {
  const diamonds = (quantity: number, weight: number): BoxOption => ({
    weight,
    prize: { kind: "currency", currency: "diamond", quantity },
  });
  const describeAll = (options: ReadonlyArray<BoxOption>) =>
    describeBox(options, {
      theme: String,
      group: String,
      artist: String,
      background: String,
      profileSet: String,
    });

  it("become a range where the amounts are equally likely", () => {
    assert.deepStrictEqual(describeAll([diamonds(20, 1), diamonds(1_000, 1), diamonds(5, 2)]), [
      { text: "20 to 1,000 diamonds", percent: 50 },
      { text: "5 diamonds", percent: 50 },
    ]);
    const pack = { kind: "pack", pack: "premium", pool: { kind: "regular" }, size: 5 } as const;
    assert.deepStrictEqual(
      describeAll([
        { weight: 1, prize: pack },
        { weight: 1, prize: pack },
        { weight: 1, prize: { kind: "power_ups", percent: 50, quantity: 1 } },
      ]),
      [
        { text: "a premium pack with 5 cards", percent: 33.333 },
        { text: "a premium pack with 5 cards", percent: 33.333 },
        { text: "1 power-up card (50%)", percent: 33.333 },
      ],
    );
  });
});
