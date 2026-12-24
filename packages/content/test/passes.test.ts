import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import type { GameCatalog } from "../src/catalog.ts";
import { type EventRun, isClashing } from "../src/events.ts";
import { ORIGINAL_CONTENT } from "../src/GameContent.ts";
import type { PassMission } from "../src/missions.ts";
import { NEW_GOALS } from "../src/missionTexts.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import { packOffers, passOffers } from "../src/offers.ts";
import {
  daysToFinish,
  levelAt,
  passMissions,
  pointsForAll,
  pointsInRun,
  StarPass,
  thresholdsOf,
  weekOfPass,
} from "../src/passes.ts";
import type { Prize } from "../src/prizes.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";

const text = (english: string) => ({ english, korean: null });
const diamond: Prize = { kind: "currency", currency: "diamond", quantity: 1 };

const mission = (code: number, points: number): PassMission => ({
  code,
  title: text("Title"),
  text: text(`Mission ${code}`),
  goal: NEW_GOALS.songs,
  points,
  link: null,
});
const level = (points: number, premium: Prize = diamond) => ({
  points,
  free: null,
  premium,
  preview: null,
});

/** 10 points every day but Sunday, and 100 in each of two weeks. */
const PASS: StarPass = {
  kind: "star_pass",
  code: 1,
  name: text("Pass"),
  help: text("{period}"),
  banner: "/banner.png",
  preview: "/preview.png",
  shopPicture: null,
  levelPrice: 100,
  premiumPrice: 1_000,
  levels: [level(50), level(70), level(200)],
  daily: [[], ...[1, 2, 3, 4, 5, 6].map((code) => [mission(code, 10)])],
  weekly: [[mission(7, 60), mission(8, 40)], [mission(9, 100)]],
};

/** 25 December 2026 is a Friday. */
const RUN: EventRun = {
  id: 3,
  kind: "star_pass",
  event: 1,
  startsAt: "2026-12-25T14:00",
  endsAt: "2027-01-08T14:00",
};

describe("Star passes", () => {
  it("have a level for each number of points", () => {
    assert.deepStrictEqual(thresholdsOf(PASS.levels), [0, 50, 120]);
    assert.deepStrictEqual(
      [0, 49, 50, 119, 120, 9_999].map((points) => levelAt(PASS.levels, points)),
      [1, 1, 2, 2, 3, 3],
    );
    assert.strictEqual(pointsForAll(PASS.levels), 120);
  });

  it("change their week on the weekday they began on, at midnight", () => {
    assert.deepStrictEqual(
      ["2026-12-25", "2026-12-31", "2027-01-01", "2027-01-08"].map((day) => weekOfPass(RUN, day)),
      [1, 1, 2, 3],
    );
  });

  it("say how many points the missions give in a run", () => {
    // From Friday to Friday are 15 days, two of them Sundays
    assert.strictEqual(pointsInRun(PASS, RUN), 13 * 10 + 200);
    // Until midnight on Saturday, so Sunday does not begin
    assert.strictEqual(pointsInRun(PASS, { ...RUN, endsAt: "2026-12-27T00:00" }), 20 + 100);
    assert.strictEqual(daysToFinish(PASS), 3);
    assert.isUndefined(daysToFinish({ ...PASS, levels: [level(5_000), level(1)] }));
  });

  it("number their missions from Sunday on, and then by weeks", () => {
    assert.deepStrictEqual(
      passMissions(PASS).map(({ mission: { code }, time }) => [
        code,
        time.kind === "day" ? time.weekday : `week ${time.week}`,
      ]),
      [
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 4],
        [5, 5],
        [6, 6],
        [7, "week 1"],
        [8, "week 1"],
        [9, "week 2"],
      ],
    );
  });

  it("only exist in ways that the game can show", () => {
    const isPass = Schema.is(StarPass);
    assert.isTrue(isPass(PASS));
    // The first tab is for daily missions, and the points have 16 bits
    assert.isFalse(isPass({ ...PASS, daily: PASS.daily.map(() => []) }));
    assert.isFalse(isPass({ ...PASS, daily: PASS.daily.slice(1) }));
    assert.isFalse(isPass({ ...PASS, weekly: [[]] }));
    assert.isFalse(isPass({ ...PASS, levels: Array.from({ length: 40 }, () => level(1_000)) }));
  });

  it("can be on together, but not the same one twice", () => {
    const other = { ...RUN, id: 4, startsAt: "2027-01-01T14:00", endsAt: "2027-01-10T14:00" };
    assert.isTrue(isClashing(RUN, other));
    assert.isFalse(isClashing(RUN, { ...other, event: 2 }));
    assert.isFalse(isClashing(RUN, { ...other, startsAt: RUN.endsAt }));
  });

  it("have offers whose numbers no pack has", () => {
    const content = {
      ...ORIGINAL_CONTENT,
      events: [RUN],
      themes: [{ id: 1, release: 1, startsOn: "2026-12-25", endsOn: "2026-12-26" }],
    };
    const [offer] = passOffers({ content, catalog: { events: [PASS] } });
    assert.deepInclude(offer, { code: 2_003, price: 1_000, startsAt: Date.UTC(2026, 11, 25, 5) });
    assert.isTrue(packOffers(content).every(({ code }) => code >= 10_000));
  });

  it("wait while a reward or a mission names something that is not in the game", () => {
    const catalog = (pass: StarPass): GameCatalog => ({
      artists: [],
      groups: [],
      edges: [],
      releases: [],
      songs: [],
      events: [pass],
      missions: ORIGINAL_MISSIONS,
    });
    const ofAlbum: Prize = {
      kind: "pack",
      pack: "premium",
      pool: { kind: "group", group: 1 },
      size: 10,
    };
    const song: PassMission = {
      ...mission(1, 10),
      goal: { ...NEW_GOALS.songs, songs: { kind: "song", song: 1 } },
    };
    const impossible = {
      ...PASS,
      levels: [level(1), level(1, ofAlbum)],
      weekly: [[song]],
    };
    const next = nextCatalog(catalog(impossible), catalog(PASS), new Set(), [RUN], 0);
    assert.deepStrictEqual(next.waiting, [
      { kind: "event", name: "Pass", parts: ["Mission 1", "Level 2"] },
    ]);
    assert.deepStrictEqual(next.catalog.events, [PASS]);
  });
});
