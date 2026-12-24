import { assert, describe, it } from "@effect/vitest";
import type { GameCatalog } from "../src/catalog.ts";
import { findCatalogChanges } from "../src/catalogChanges.ts";
import { findChanges } from "../src/changes.ts";
import type { EventRun } from "../src/events.ts";
import { ORIGINAL_CONTENT } from "../src/GameContent.ts";
import {
  type EventGoal,
  type EventMission,
  type MissionEvent,
  missionsIn,
  type RegularMission,
} from "../src/missions.ts";
import { NEW_GOALS, suggestLink, suggestText, suggestTitle } from "../src/missionTexts.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";
import { EMPTY_CATALOG } from "./emptyCatalog.ts";

const text = (english: string) => ({ english, korean: null });

const mission = (code: number, goal: EventGoal): EventMission => ({
  code,
  title: text("Title"),
  text: text(`Mission ${code}`),
  goal,
  reward: { kind: "currency", currency: "diamond", quantity: 1 },
  link: null,
});
const ofTab: EventGoal = { kind: "missions", of: "tab", count: "all" };
const ofEvent: EventGoal = { kind: "missions", of: "event", count: "all" };

const event = (...tabs: ReadonlyArray<ReadonlyArray<EventMission>>): MissionEvent => ({
  kind: "missions",
  code: 1,
  name: text("Event"),
  help: text("Help"),
  banner: "/banner.png",
  footer: "/footer.png",
  backdrop: "/backdrop.png",
  footerTitle: text("Reward"),
  tabs: tabs.map((missions) => ({
    title: text("Tab"),
    description: text("Do this"),
    background: "/tab.png",
    missions,
  })),
});

describe("Missions that count others", () => {
  it("ask for all of a tab, or of the event without each other", () => {
    const missions = missionsIn(
      event(
        [mission(1, NEW_GOALS.songs), mission(2, NEW_GOALS.cards), mission(3, ofTab)],
        [
          mission(4, NEW_GOALS.power_ups),
          mission(5, ofEvent),
          mission(6, ofEvent),
          mission(7, { kind: "missions", of: "event", count: 2 }),
        ],
      ),
    );
    assert.deepStrictEqual(
      missions.map(({ mission: { code }, tab, count }) => [code, tab, count]),
      [
        [1, 1, 5],
        [2, 1, 10],
        [3, 1, 2],
        [4, 2, 10],
        [5, 2, 4],
        [6, 2, 4],
        [7, 2, 2],
      ],
    );
  });
});

describe("The texts of missions", () => {
  const names = {
    song: () => "Hi High",
    group: () => "[+ +]",
    theme: () => "HEAT",
    artist: () => "Chuu",
    member: () => "HeeJin",
  };
  const suggest = (goal: EventGoal | RegularMission["goal"]) => suggestText(goal, names);

  it("say what to do", () => {
    const { songs, cards, power_ups: powerUps } = NEW_GOALS;
    for (const [goal, expected] of [
      [songs, "Clear any song 5 times (any mode)"],
      [
        { ...songs, songs: { kind: "song", song: 1 }, difficulty: 2, count: 1, maxMisses: 0 },
        "Clear 'Hi High' 1 time with 3 stars (hard mode)",
      ],
      [
        { ...songs, songs: { kind: "group", group: 1 }, isDistinct: true, isFullCombo: true },
        "Clear 5 different songs of [+ +] with a full combo (any mode)",
      ],
      [
        { ...songs, maxGoods: 0, minSuperPerfects: 200, minScore: 1_300_000, count: 1 },
        "Clear any song 1 time with 0 GOOD, 200 S.PERFECT or more, and 1,300,000 points or more (any mode)",
      ],
      [
        { ...cards, cards: { kind: "theme", theme: 1, member: 1 }, grade: 2, count: 1 },
        "Obtain 1 card of HeeJin from 'HEAT' (A Grade or above / upgrade included)",
      ],
      [
        { ...cards, cards: { kind: "artist", artist: 1 }, isPrism: true, includesUpgrades: false },
        "Obtain 10 Prism cards of Chuu (any Grade / upgrade not included)",
      ],
      [
        { ...powerUps, group: 1, grade: 4, isSuccess: true },
        "Successfully power up cards from [+ +] 10 times (R Grade)",
      ],
      [ofTab, "Clear all {count} missions above"],
      [{ kind: "missions", count: 4 }, "Clear 4 daily missions"],
    ] as const satisfies ReadonlyArray<readonly [Parameters<typeof suggest>[0], string]>) {
      assert.strictEqual(suggest(goal), expected);
    }
    assert.strictEqual(suggestTitle({ ...songs, minScore: 1 }), "Achieve Score");
  });

  it("come with a place to do it", () => {
    const inHeat = {
      ...NEW_GOALS.cards,
      cards: { kind: "theme", theme: 7, member: null },
    } as const;
    const isLimited = (theme: number) => theme === 7;
    assert.deepStrictEqual(suggestLink(inHeat, isLimited), { kind: "shop", tab: "limited_packs" });
    assert.deepStrictEqual(suggestLink(NEW_GOALS.cards, isLimited), {
      kind: "shop",
      tab: "card_packs",
    });
    assert.isNull(suggestLink(ofEvent, isLimited));
  });
});

const catalog = (
  events: ReadonlyArray<MissionEvent>,
  missions: ReadonlyArray<RegularMission> = ORIGINAL_MISSIONS,
): GameCatalog => ({
  ...EMPTY_CATALOG,
  songs: [{ code: 1, name: "Hidden", group: 1, isHidden: true, details: null }],
  events,
  missions,
});
const RUN: EventRun = {
  id: 1,
  kind: "missions",
  event: 1,
  startsAt: "2026-12-25T14:00",
  endsAt: "2027-01-05T14:00",
};

describe("The next publication", () => {
  const next = (draft: GameCatalog, live: GameCatalog) =>
    nextCatalog(draft, live, new Set(), [RUN], 0);
  const possible = event([mission(1, NEW_GOALS.songs)]);

  it("leaves out missions about something that is not in the game", () => {
    const hidden = mission(2, { ...NEW_GOALS.songs, songs: { kind: "song", song: 1 } });
    const impossible = event([mission(1, NEW_GOALS.songs), hidden]);
    const first = next(catalog([impossible]), catalog([]));
    assert.deepStrictEqual(first.catalog.events, []);
    assert.deepStrictEqual(first.waiting, [{ kind: "event", name: "Event", parts: ["Mission 2"] }]);
    // Players keep what they have
    assert.deepStrictEqual(next(catalog([impossible]), catalog([possible])).catalog.events, [
      possible,
    ]);

    const [one, ...others] = ORIGINAL_MISSIONS;
    if (one === undefined) return assert.fail("there are missions");
    const aboutTheme: RegularMission = {
      ...one,
      period: "daily",
      goal: { ...NEW_GOALS.cards, cards: { kind: "theme", theme: 9, member: null } },
    };
    const daily = next(catalog([], [aboutTheme, ...others]), catalog([]));
    assert.deepStrictEqual(daily.catalog.missions, ORIGINAL_MISSIONS);
    assert.strictEqual(daily.waiting[0]?.kind, "mission");
  });

  it("names changes of daily missions and of the pool", () => {
    const [one, two, ...others] = ORIGINAL_MISSIONS;
    if (one === undefined || two === undefined) return assert.fail("there are missions");
    const added: RegularMission = { ...one, code: 10_001, text: text("Something new") };
    const changed: RegularMission = { ...two, use: "pool" };
    assert.deepStrictEqual(
      findCatalogChanges(catalog([]), catalog([], [changed, ...others, added])),
      [
        { kind: "mission_removed", name: "Clear any song by today’s album (any difficulty)" },
        { kind: "mission_changed", name: "Clear today’s song by today’s album (any difficulty)" },
        { kind: "mission_added", name: "Something new" },
      ],
    );
    const missionPool = { daily: 2, weekly: 0 };
    assert.deepStrictEqual(findChanges(ORIGINAL_CONTENT, { ...ORIGINAL_CONTENT, missionPool }), [
      { kind: "mission_pool", from: { daily: 0, weekly: 0 }, to: missionPool },
    ]);
  });
});
