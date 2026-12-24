import { assert, describe, it, layer } from "@effect/vitest";
import { type EventRun, gameCodeOf } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { DeedGoal, MissionEvent, RegularMission, SongGoal } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import type { Grade } from "@sslo/database/types";
import { gt } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import type { Card } from "../src/catalog/Catalog.ts";
import { GameCode } from "../src/game/GameError.ts";
import type { Deed } from "../src/missions/deeds.ts";
import { advance, type Facts } from "../src/missions/progress.ts";
import { CANDLES, ORIGINAL_CATALOG, PLAY_MISSIONS, publish } from "./originalCatalog.ts";
import { receiveCards } from "./playMissions.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const HEEJIN_NORMAL = 1;
const HEEJIN_PRISM = 2;
const HEEJIN_ELSEWHERE = 3;
const POWER_UP = 4;

const card = (code: number, changes: Partial<Card> = {}): Card => ({
  code,
  groupID: 1001,
  artistID: 1,
  theme: 1001,
  type: 0,
  percentage: 1,
  intensifyPercentage: 0,
  ...changes,
});
const CARDS = new Map(
  [
    card(HEEJIN_NORMAL),
    card(HEEJIN_PRISM, { type: 1, theme: 1002 }),
    card(HEEJIN_ELSEWHERE, { groupID: 2001, artistID: 21, theme: 2001 }),
    card(POWER_UP, { intensifyPercentage: 100 }),
  ].map((row) => [row.code, row]),
);

const FACTS: Facts = {
  card: (code) => CARDS.get(code),
  artistOf: (member) => (member === 1 || member === 21 ? 7 : undefined),
  today: { group: 1001, song: 5 },
};

const SONG = {
  kind: "song_cleared",
  songCode: 5,
  groupCode: 1001,
  difficulty: 1,
  score: 1_300_000,
  misses: 0,
  goods: 0,
  superPerfects: 200,
  isFullCombo: true,
} as const satisfies Deed;

const received = (cardCode: number, grade: Grade, isUpgrade = false): Deed => ({
  kind: "cards_received",
  cards: [{ cardCode, grade }],
  isUpgrade,
});
const poweredUp = (cardCode: number, grade: Grade, attempts: number, successes: number): Deed => ({
  kind: "card_powered_up",
  card: { cardCode, grade },
  attempts,
  successes,
});

const songs = (goal: Partial<SongGoal> = {}): DeedGoal => ({ ...NEW_GOALS.songs, ...goal });
const cards = (goal: Partial<Extract<DeedGoal, { kind: "cards" }>> = {}): DeedGoal => ({
  ...NEW_GOALS.cards,
  ...goal,
});
const powerUps = (goal: Partial<Extract<DeedGoal, { kind: "power_ups" }>> = {}): DeedGoal => ({
  ...NEW_GOALS.power_ups,
  ...goal,
});

const count = (goal: DeedGoal, ...deeds: ReadonlyArray<Deed>): number =>
  advance(goal, { progress: 0, counted: [] }, deeds, FACTS).progress;

describe("Rules of missions", () => {
  it("know every condition for songs", () => {
    for (const [goal, yes, no] of [
      [songs(), SONG, received(HEEJIN_NORMAL, 0)],
      [songs({ songs: { kind: "group", group: 1001 } }), SONG, { ...SONG, groupCode: 2001 }],
      [songs({ songs: { kind: "song", song: 5 } }), SONG, { ...SONG, songCode: 6 }],
      [songs({ songs: { kind: "group_of_the_day" } }), SONG, { ...SONG, groupCode: 2001 }],
      [songs({ songs: { kind: "song_of_the_day" } }), SONG, { ...SONG, songCode: 6 }],
      [songs({ difficulty: 1 }), SONG, { ...SONG, difficulty: 2 }],
      [songs({ maxMisses: 0 }), SONG, { ...SONG, misses: 1 }],
      [songs({ maxGoods: 0 }), SONG, { ...SONG, goods: 1 }],
      [songs({ minSuperPerfects: 200 }), SONG, { ...SONG, superPerfects: 199 }],
      [songs({ minScore: 1_300_000 }), SONG, { ...SONG, score: 1_299_999 }],
      [songs({ isFullCombo: true }), SONG, { ...SONG, isFullCombo: false }],
    ] as const satisfies ReadonlyArray<readonly [DeedGoal, Deed, Deed]>) {
      assert.strictEqual(count(goal, yes), 1, JSON.stringify(goal));
      assert.strictEqual(count(goal, no), 0, JSON.stringify(goal));
    }
  });

  it("know every condition for cards, and leave out power-up cards", () => {
    for (const [goal, yes, no] of [
      [cards(), received(HEEJIN_NORMAL, 0), received(POWER_UP, 0)],
      [
        cards({ cards: { kind: "artist", artist: 7 } }),
        received(HEEJIN_ELSEWHERE, 0),
        received(99, 0),
      ],
      [
        cards({ cards: { kind: "group", group: 1001, member: null } }),
        received(HEEJIN_PRISM, 0),
        received(HEEJIN_ELSEWHERE, 0),
      ],
      [
        cards({ cards: { kind: "group", group: 1001, member: 1 } }),
        received(HEEJIN_NORMAL, 0),
        received(HEEJIN_ELSEWHERE, 0),
      ],
      [
        cards({ cards: { kind: "theme", theme: 1002, member: null } }),
        received(HEEJIN_PRISM, 0),
        received(HEEJIN_NORMAL, 0),
      ],
      [
        cards({ cards: { kind: "theme", theme: 2001, member: 21 } }),
        received(HEEJIN_ELSEWHERE, 0),
        received(HEEJIN_NORMAL, 0),
      ],
      [cards({ grade: 2 }), received(HEEJIN_NORMAL, 3), received(HEEJIN_NORMAL, 1)],
      [cards({ isPrism: true }), received(HEEJIN_PRISM, 0), received(HEEJIN_NORMAL, 0)],
      [cards({ includesUpgrades: true }), received(HEEJIN_NORMAL, 1, true), SONG],
      [
        cards({ includesUpgrades: false }),
        received(HEEJIN_NORMAL, 1),
        received(HEEJIN_NORMAL, 1, true),
      ],
    ] as const satisfies ReadonlyArray<readonly [DeedGoal, Deed, Deed]>) {
      assert.strictEqual(count(goal, yes), 1, JSON.stringify(goal));
      assert.strictEqual(count(goal, no), 0, JSON.stringify(goal));
    }
  });

  it("count tries or successes of power ups, by the grade and album of the card", () => {
    const deed = poweredUp(HEEJIN_NORMAL, 2, 5, 3);
    assert.strictEqual(count(powerUps(), deed), 5);
    assert.strictEqual(count(powerUps({ isSuccess: true }), deed), 3);
    assert.strictEqual(count(powerUps({ grade: 2 }), deed), 5);
    assert.strictEqual(count(powerUps({ grade: 3 }), deed), 0);
    assert.strictEqual(count(powerUps({ group: 1001 }), deed), 5);
    assert.strictEqual(count(powerUps({ group: 2001 }), deed), 0);
  });

  it("count bought cards and days", () => {
    assert.strictEqual(count(NEW_GOALS.purchases, { kind: "cards_bought", count: 10 }), 10);
    assert.strictEqual(count(NEW_GOALS.attendance, { kind: "attended" }), 1);
    assert.strictEqual(count(NEW_GOALS.attendance, SONG), 0);
  });

  it("count different songs and cards once, also later", () => {
    const goal = songs({ isDistinct: true });
    const first = advance(
      goal,
      { progress: 0, counted: [] },
      [SONG, SONG, { ...SONG, songCode: 6 }],
      FACTS,
    );
    assert.deepStrictEqual(first, { progress: 2, counted: [5, 6] });
    const second = advance(goal, first, [SONG, { ...SONG, songCode: 7 }], FACTS);
    assert.deepStrictEqual(second, { progress: 3, counted: [5, 6, 7] });
    const twice = [received(HEEJIN_NORMAL, 0), received(HEEJIN_NORMAL, 1)];
    assert.strictEqual(count(cards({ isDistinct: true }), ...twice), 1);
  });
});

const RUN: EventRun = {
  id: 1,
  kind: "missions",
  event: PLAY_MISSIONS.code,
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-01-05T00:00",
};
const DAY = 24 * 60 * 60 * 1000;

/** The clock of a test starts at nine in the morning in Korea. */
const at = (days: number, hours = 0) => TestClock.setTime(days * DAY + hours * 60 * 60 * 1000);

const run = (
  events: GameContent["events"],
  catalog: Partial<typeof ORIGINAL_CATALOG> = { events: [PLAY_MISSIONS] },
  content: Partial<GameContent> = {},
) => publish({ ...ORIGINAL_CONTENT, events, ...content }, { ...ORIGINAL_CATALOG, ...catalog });

/** Each test starts with the original game, on the first day. */
const fromTheStart = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* TestClock.setTime(0);
    yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
    return yield* test;
  });

const MissionList = Schema.Array(
  Schema.Struct({
    code: Schema.Int,
    category: Schema.Int,
    status: Schema.Int,
    progress: Schema.Int,
    progressId: Schema.Int,
    eventCode: Schema.optionalKey(Schema.Int),
    groupCode: Schema.optionalKey(Schema.Int),
  }),
);
const eventMissions = (player: TestPlayer) =>
  resultOf(player.call("Mission.getEventMissionList"), MissionList);
const dailyMissions = (player: TestPlayer) =>
  resultOf(player.call("Mission.getMissionList"), MissionList);
const progressOf = (player: TestPlayer) =>
  Effect.map(eventMissions(player), (list) => list.map(({ progress }) => progress));

const claim = (player: TestPlayer, progressId = 0) =>
  player.call("Mission.getMissionReward", progressId);
const rewardOf = (player: TestPlayer, progressId?: number) =>
  Effect.map(
    resultOf(claim(player, progressId), Schema.Struct({ reward: RewardList })),
    ({ reward }) => reward,
  );

const receive = (player: TestPlayer, amount: number) =>
  receiveCards(
    player,
    Array.from({ length: amount }, () => ({ cardCode: 1001, grade: 0 })),
  );

layer(TestApp)("Event missions", (it) => {
  it.effect("can be finished with all bonuses, and pay once", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run([RUN]);
        const player = yield* newPlayer("HeeJin");
        const [first] = yield* eventMissions(player);
        assert.deepInclude(first, {
          code: 10_001,
          category: 2,
          status: 0,
          eventCode: gameCodeOf(RUN),
          groupCode: 1,
        });
        assert.strictEqual(
          yield* codeOf(claim(player, first?.progressId)),
          GameCode.MissionUnavailable,
        );

        const { invoke } = yield* playSong(player);
        const pushed = invoke.find(({ method }) => method === "updateMissionProgress");
        assert.isTrue(
          pushed?.params.some((mission) =>
            Schema.is(
              Schema.Struct({
                category: Schema.Literal(2),
                code: Schema.Literal(10_001),
                eventCode: Schema.Literal(gameCodeOf(RUN)),
                progress: Schema.Literal(1),
              }),
            )(mission),
          ),
        );
        assert.deepStrictEqual(yield* progressOf(player), [1, 0, 0, 0, 0]);
        yield* (yield* Cards).create(player.id, [{ cardCode: 1001, grade: 4, level: 50 }], true);
        yield* playSong(player, { score: 1_000_000 });
        // Two songs, the score, and the bonus of the tab count for the bonus of the event
        assert.deepStrictEqual(yield* progressOf(player), [2, 1, 2, 0, 3]);
        yield* receive(player, 5);
        const done = yield* eventMissions(player);
        assert.deepStrictEqual(
          done.map(({ status, progress }) => [status, progress]),
          [
            [1, 2],
            [1, 1],
            [1, 2],
            [1, 5],
            [1, 4],
          ],
        );

        const [, , bonus] = done;
        const [wallpaper] = yield* rewardOf(player, bonus?.progressId);
        assert.deepInclude(wallpaper, { item: 56, tag: "missionReward" });
        assert.strictEqual(
          yield* codeOf(claim(player, bonus?.progressId)),
          GameCode.MissionUnavailable,
        );
        const claims = Array.from({ length: 5 }, () => codeOf(claim(player, done[0]?.progressId)));
        const codes = yield* Effect.all(claims, { concurrency: "unbounded" });
        assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 1);
        assert.deepStrictEqual(
          (yield* eventMissions(player)).map(({ status }) => status),
          [2, 1, 2, 1, 1],
        );
      }),
    ),
  );

  it.effect("of two events count at once, next to a collecting event", () =>
    fromTheStart(
      Effect.gen(function* () {
        const other: MissionEvent = {
          ...PLAY_MISSIONS,
          code: 9,
          tabs: PLAY_MISSIONS.tabs.slice(1),
        };
        yield* run(
          [
            RUN,
            { ...RUN, id: 2, event: 9 },
            { ...RUN, id: 3, kind: "collecting", event: CANDLES.code },
          ],
          { events: [PLAY_MISSIONS, other, CANDLES] },
        );
        const player = yield* newPlayer("HyunJin");
        yield* receive(player, 2);
        const list = yield* eventMissions(player);
        assert.deepStrictEqual(
          list.map(({ code, eventCode, progress }) => [code, eventCode, progress]),
          [
            [10_001, 10_001, 0],
            [10_002, 10_001, 0],
            [10_003, 10_001, 0],
            [10_004, 10_001, 2],
            [10_005, 10_001, 0],
            // One number is for the end of the first page
            [10_007, 10_002, 2],
            [10_008, 10_002, 0],
          ],
        );
        yield* playSong(player, { eventItems: 10 });
        assert.strictEqual((yield* progressOf(player))[0], 1);
        const { ticketCount } = yield* resultOf(
          player.call("Promotion.getCollectEventInfo", 10_003),
          Schema.Struct({ ticketCount: Schema.Int }),
        );
        assert.strictEqual(ticketCount, 10);
        assert.strictEqual(new Set(list.map(({ progressId }) => progressId)).size, 7);
      }),
    ),
  );

  it.effect("end with the event, and start from nothing when it runs again", () =>
    fromTheStart(
      Effect.gen(function* () {
        const again = { ...RUN, id: 2, startsAt: "1970-01-06T00:00", endsAt: "1970-01-07T00:00" };
        yield* run([RUN, again]);
        const player = yield* newPlayer("HaSeul");
        yield* receive(player, 5);
        const [, , , collected] = yield* eventMissions(player);
        assert.strictEqual(collected?.status, 1);

        yield* at(4);
        assert.deepStrictEqual(yield* eventMissions(player), []);
        assert.strictEqual(
          yield* codeOf(claim(player, collected?.progressId)),
          GameCode.MissionUnavailable,
        );
        yield* receive(player, 1);

        yield* at(5);
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 0, 0, 0]);
        yield* receive(player, 1);
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 0, 1, 0]);
        const [next] = yield* eventMissions(player);
        assert.strictEqual(next?.eventCode, gameCodeOf(again));
      }),
    ),
  );

  it.effect("wait for the next login of players whose game does not know them", () =>
    fromTheStart(
      Effect.gen(function* () {
        const player = yield* newPlayer("YeoJin");
        yield* TestClock.adjust("1 minute");
        yield* run([RUN]);
        assert.deepStrictEqual(yield* eventMissions(player), []);
        const { invoke } = yield* playSong(player);
        assert.notInclude(JSON.stringify(invoke), "10001");

        const again = yield* player.relogin;
        assert.deepStrictEqual(yield* progressOf(again), [0, 0, 0, 0, 0]);
      }),
    ),
  );

  it.effect("stay in every tab that the player's game shows, but no longer count or pay", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run([RUN]);
        const player = yield* newPlayer("Chuu");
        yield* receive(player, 5);
        const collected = (yield* eventMissions(player)).find(({ code }) => code === 10_004);
        assert.strictEqual(collected?.status, 1);

        // Staff remove the second tab, and then the event
        yield* TestClock.adjust("1 minute");
        yield* run([RUN], {
          events: [{ ...PLAY_MISSIONS, tabs: PLAY_MISSIONS.tabs.slice(0, 1) }],
        });
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 0, 5, 1]);
        yield* TestClock.adjust("1 minute");
        yield* run([]);
        yield* playSong(player);
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 0, 5, 1]);
        assert.strictEqual(
          yield* codeOf(claim(player, collected?.progressId)),
          GameCode.MissionUnavailable,
        );

        assert.deepStrictEqual(yield* eventMissions(yield* player.relogin), []);
      }),
    ),
  );

  it.effect("that changed are gone until the player's game brings the new ones", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run([RUN]);
        const player = yield* newPlayer("ViVi");
        yield* receive(player, 5);
        const [, , , collected] = yield* eventMissions(player);

        yield* TestClock.adjust("1 minute");
        const [first, second] = PLAY_MISSIONS.tabs;
        if (first === undefined || second === undefined) return assert.fail("there are two tabs");
        const [cardMission, grand] = second.missions;
        if (cardMission === undefined || grand === undefined) return assert.fail("missing");
        const changed: MissionEvent = {
          ...PLAY_MISSIONS,
          tabs: [
            { ...first, missions: first.missions.slice(1) },
            {
              ...second,
              missions: [
                { ...cardMission, reward: { kind: "currency", currency: "diamond", quantity: 9 } },
                grand,
              ],
            },
          ],
        };
        yield* run([RUN], { events: [changed] });
        assert.strictEqual(
          yield* codeOf(claim(player, collected?.progressId)),
          GameCode.MissionUnavailable,
        );
        // Neither the one that was removed nor the one with another reward. The others keep their numbers
        assert.deepStrictEqual(
          (yield* eventMissions(player)).map(({ code }) => code),
          [10_002, 10_003, 10_005],
        );

        const again = yield* player.relogin;
        const list = yield* eventMissions(again);
        assert.deepStrictEqual(
          list.map(({ code, progress }) => [code, progress]),
          [
            [10_001, 0],
            [10_002, 0],
            [10_003, 5],
            [10_004, 1],
          ],
        );
        const [reward] = yield* rewardOf(again, collected?.progressId);
        assert.deepInclude(reward, { item: 9, quantity: 9 });
      }),
    ),
  );

  it.effect("send cards to the mailbox if there is no room", () =>
    fromTheStart(
      Effect.gen(function* () {
        const [, tab] = PLAY_MISSIONS.tabs;
        const [first] = tab?.missions ?? [];
        if (tab === undefined || first === undefined) return assert.fail("missing");
        const pack = {
          kind: "pack",
          pack: "premium",
          pool: { kind: "regular" },
          size: 5,
        } as const;
        yield* run([RUN], {
          events: [
            { ...PLAY_MISSIONS, tabs: [{ ...tab, missions: [{ ...first, reward: pack }] }] },
          ],
        });
        const player = yield* newPlayer("KimLip");
        yield* receive(player, 5);
        yield* (yield* Cards).create(
          player.id,
          Array.from({ length: 184 }, () => ({ cardCode: 1001, grade: 0, level: 1 })),
        );
        const [mission] = yield* eventMissions(player);
        const { code, result, invoke } = yield* claim(player, mission?.progressId);
        assert.strictEqual(code, GameCode.Ok);
        assert.deepStrictEqual(result, { reward: [] });
        assert.include(
          invoke.map(({ method }) => method),
          "exceedMaxCardInventory",
        );
        const Messages = Schema.Array(Schema.Struct({ quantity: Schema.Int }));
        assert.deepStrictEqual(yield* resultOf(player.call("PostBox.getMessageList"), Messages), [
          { quantity: 5 },
        ]);
      }),
    ),
  );

  it.effect("hear of bought cards, power ups, merged cards and attendance", () =>
    fromTheStart(
      Effect.gen(function* () {
        const [, tab] = PLAY_MISSIONS.tabs;
        const [first] = tab?.missions ?? [];
        if (tab === undefined || first === undefined) return assert.fail("missing");
        const goals = [
          NEW_GOALS.purchases,
          { ...NEW_GOALS.cards, includesUpgrades: false },
          { ...NEW_GOALS.cards, grade: 1, includesUpgrades: true },
          NEW_GOALS.power_ups,
          { ...NEW_GOALS.power_ups, isSuccess: true },
          NEW_GOALS.attendance,
        ] as const satisfies ReadonlyArray<DeedGoal>;
        const missions = goals.map((goal, index) => ({ ...first, code: 200 + index, goal }));
        yield* run([RUN], { events: [{ ...PLAY_MISSIONS, tabs: [{ ...tab, missions }] }] });
        const player = yield* newPlayer("JinSoul");

        yield* player.call("Attendance.checkAttendance");
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 0, 0, 0, 1]);

        const [target = 0, match = 0, low = 0, powerUp = 0] = (yield* (yield* Cards).create(
          player.id,
          [
            { cardCode: 1001, grade: 0, level: 5 },
            { cardCode: 1001, grade: 0, level: 5 },
            { cardCode: 1001, grade: 0, level: 1 },
            { cardCode: 30_001, grade: 0, level: 1 },
          ],
        )).map(({ id }) => id);
        yield* player.call("CardInventory.upgrade", target, match, 1);
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 1, 1, 1, 1]);
        yield* player.call("CardInventory.intensify", low, `[${powerUp}]`, 1, 1);
        assert.deepStrictEqual(yield* progressOf(player), [0, 0, 1, 2, 2, 1]);

        const before = (yield* getPlayer(player.id)).rhythmPoints;
        yield* player.call("Store.buyCardPack", 5);
        assert.isBelow((yield* getPlayer(player.id)).rhythmPoints, before);
        const [bought, got] = yield* progressOf(player);
        assert.isAbove(bought ?? 0, 0);
        assert.strictEqual(got, bought);
      }),
    ),
  );
});

const inPool = (code: number, period: "daily" | "weekly"): RegularMission => ({
  code,
  period,
  use: "pool",
  title: { english: "From the pool", korean: null },
  text: { english: `Mission ${code}`, korean: null },
  goal: { kind: "purchases", count: 1 },
  reward: { kind: "currency", currency: "diamond", quantity: 1 },
  link: null,
});

const codesOf = (player: TestPlayer) =>
  Effect.map(dailyMissions(player), (list) => list.map(({ code }) => code));

layer(TestApp)("Daily and weekly missions", (it) => {
  it.effect("are the original ones until somebody changes them", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run([]);
        const player = yield* newPlayer("Choerry");
        const list = yield* dailyMissions(player);
        assert.deepStrictEqual(
          list.map(({ code, category }) => [code, category]),
          [
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
            [5, 0],
            [11, 1],
            [12, 1],
            [13, 1],
            [14, 1],
            [15, 1],
          ],
        );
      }),
    ),
  );

  it.effect("from the pool are the same for everyone, and change at two at night in Korea", () =>
    fromTheStart(
      Effect.gen(function* () {
        const POOL = [20_001, 20_002, 20_003, 20_004, 20_005];
        const missions = [
          ...ORIGINAL_MISSIONS,
          ...POOL.map((code) => inPool(code, "daily")),
          inPool(20_010, "weekly"),
          inPool(20_011, "weekly"),
        ];
        // Published before the day began, because changes of the pool wait for the next day
        const { db } = yield* Database;
        yield* db.insert(contentRevisions).values({
          content: { ...ORIGINAL_CONTENT, missionPool: { daily: 2, weekly: 1 } },
          catalog: { ...ORIGINAL_CATALOG, missions },
          publishedAt: new Date(1),
        });
        yield* at(1);
        const one = yield* newPlayer("Yves");
        const other = yield* newPlayer("GoWon");
        const picked = (player: TestPlayer) =>
          Effect.map(codesOf(player), (codes) => codes.filter((code) => POOL.includes(code)));

        const seen = new Set<number>();
        for (const day of [1, 2, 3, 4, 5]) {
          // The clock starts at nine in the morning, so this is just before and just after two at night
          yield* at(day, 16.9);
          const before = yield* picked(one);
          assert.strictEqual(before.length, 2);
          assert.deepStrictEqual(yield* picked(other), before);
          yield* at(day, 17.1);
          const after = yield* picked(one);
          assert.strictEqual(after.length, 2);
          assert.notDeepEqual(after, before);
          for (const code of after) seen.add(code);
        }
        // Each one gets its turn
        assert.deepStrictEqual(
          [...seen].toSorted((a, b) => a - b),
          POOL,
        );
        const weekly = (yield* codesOf(one)).filter((code) => code === 20_010 || code === 20_011);
        assert.strictEqual(weekly.length, 1);
        assert.strictEqual((yield* codesOf(one)).length, 10 + 2 + 1);
      }),
    ),
  );

  it.effect("only change for a day that has begun if they are always there", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* TestClock.adjust("1 minute");
        const always: RegularMission = { ...inPool(20_001, "daily"), use: "always" };
        yield* run(
          [],
          { missions: [...ORIGINAL_MISSIONS.slice(1), always, inPool(20_002, "daily")] },
          { missionPool: { daily: 1, weekly: 0 } },
        );
        const player = yield* newPlayer("Hyeju");
        assert.deepStrictEqual(yield* codesOf(player), [2, 3, 4, 5, 11, 12, 13, 14, 15, 20_001]);
        yield* player.call("Store.buyCardPack", 5);
        const list = new Map((yield* dailyMissions(player)).map((row) => [row.code, row]));
        // Both missions about bought cards count for the one that asks for four others
        assert.strictEqual(list.get(20_001)?.status, 1);
        assert.strictEqual(list.get(5)?.progress, 2);
        const [reward] = yield* rewardOf(player, list.get(20_001)?.progressId);
        assert.deepInclude(reward, { item: 9, quantity: 1 });

        yield* at(0, 17.1);
        assert.include(yield* codesOf(player), 20_002);
      }),
    ),
  );

  it.effect("that get harder stay done once claimed, and a week counts each day once", () =>
    fromTheStart(
      Effect.gen(function* () {
        const asking = (goals: Readonly<Record<number, number>>) =>
          ORIGINAL_MISSIONS.map((mission): RegularMission => {
            const count = goals[mission.code];
            return count === undefined || mission.period === "weekly"
              ? mission
              : { ...mission, goal: { ...mission.goal, count } };
          });
        const PURCHASE = 4;
        const SET = 5;
        const DAYS = 14;
        const find = (player: TestPlayer, wanted: number) =>
          Effect.map(dailyMissions(player), (list) => list.find(({ code }) => code === wanted));

        yield* TestClock.adjust("1 minute");
        yield* run([], { missions: asking({ [SET]: 1 }) });
        const player = yield* newPlayer("HaSeul");
        yield* player.call("Store.buyCardPack", 5);
        yield* rewardOf(player, (yield* find(player, PURCHASE))?.progressId);
        assert.strictEqual((yield* find(player, DAYS))?.progress, 1);

        yield* TestClock.adjust("1 minute");
        const added: RegularMission = { ...inPool(20_001, "daily"), use: "always" };
        yield* run([], { missions: [...asking({ [PURCHASE]: 1000, [SET]: 2 }), added] });
        const again = yield* player.relogin;
        assert.strictEqual((yield* find(again, SET))?.status, 0);
        yield* again.call("Store.buyCardPack", 5);
        assert.strictEqual((yield* find(again, PURCHASE))?.status, 2);
        assert.strictEqual((yield* find(again, SET))?.status, 1);
        assert.strictEqual((yield* find(again, DAYS))?.progress, 1);
      }),
    ),
  );
});
