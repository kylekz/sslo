import { assert, layer } from "@effect/vitest";
import { type EventRun, gameCodeOf } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { passOffers } from "@sslo/content/offers";
import { MOST_POINTS, type StarPass } from "@sslo/content/passes";
import { Database } from "@sslo/database/Database";
import { contentRevisions, passProgress } from "@sslo/database/schema";
import { and, eq, gt } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { GameCode } from "../src/game/GameError.ts";
import { ORIGINAL_CATALOG, PLAY_PASS, publish } from "./originalCatalog.ts";
import { receiveCards } from "./playMissions.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

/** The first of January 1970 is a Thursday, and the clock of a test starts at nine in the morning in Korea. */
const THURSDAY = 4;
const RUN: EventRun = {
  id: 1,
  kind: "star_pass",
  event: PLAY_PASS.code,
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-01-15T14:00",
};
const PASS = gameCodeOf(RUN);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Midnight in Korea at the end of a day, counted from 0 for the first of January. */
const midnightAfter = (day: number): number => day * DAY + 15 * HOUR;

const run = (
  events: GameContent["events"] = [RUN],
  passes: ReadonlyArray<StarPass> = [PLAY_PASS],
) => publish({ ...ORIGINAL_CONTENT, events }, { ...ORIGINAL_CATALOG, events: passes });

const offerOf = (event: EventRun = RUN, pass: StarPass = PLAY_PASS): number =>
  passOffers({ content: { events: [event] }, catalog: { events: [pass] } })[0]?.code ?? 0;

/** Each test starts with the original game, on the first day. */
const fromTheStart = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* TestClock.setTime(0);
    yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
    return yield* test;
  });

const State = Schema.Struct({
  starPassID: Schema.Int,
  tier: Schema.Int,
  experience: Schema.Int,
  premium: Schema.Boolean,
  createdAt: Schema.Int,
  tierRewards: Schema.Array(
    Schema.Struct({
      tier: Schema.Int,
      freePassReward: Schema.Boolean,
      premiumPassReward: Schema.Boolean,
    }),
  ),
});
const statesOf = (player: TestPlayer) =>
  resultOf(player.call("StarPass.getPassStatus"), Schema.Array(State));
const stateOf = (player: TestPlayer, pass = PASS) =>
  Effect.flatMap(statesOf(player), (states) => {
    const state = states.find(({ starPassID }) => starPassID === pass);
    return state === undefined ? Effect.die(`${pass} is not on`) : Effect.succeed(state);
  });

const Mission = Schema.Struct({
  code: Schema.Int,
  category: Schema.Int,
  status: Schema.Int,
  progress: Schema.Int,
  progressId: Schema.Int,
  starPassID: Schema.Int,
});
const missionsOf = (player: TestPlayer) =>
  resultOf(player.call("StarPass.getMissionList"), Schema.Array(Mission));

const Claimed = Schema.Struct({
  reward: RewardList,
  previousTier: Schema.Int,
  currentTier: Schema.Int,
});
const claimMission = (player: TestPlayer, progressId = 0) =>
  player.call("StarPass.getMissionReward", progressId);
const claimLevel = (player: TestPlayer, level: number, isPremium = false, pass = PASS) =>
  player.call("StarPass.getTierReward", level, isPremium, pass);
const claimAll = (player: TestPlayer, pass = PASS) =>
  player.call("StarPass.getTierRewardAll", pass);
const buyLevel = (player: TestPlayer, level: number, pass = PASS) =>
  player.call("StarPass.buyTier", level, pass);
const buyPremium = (player: TestPlayer, offer = offerOf()) =>
  player.call("Store.buyRecommendItem", offer, 0);

const Rewards = Schema.Struct({ reward: RewardList });
const rewardsOf = (response: ReturnType<TestPlayer["call"]>) =>
  Effect.map(resultOf(response, Rewards), ({ reward }) => reward);

/** For a reply without anything to show, which the game would not survive as an empty list. */
const NOTHING = {
  tag: "starPass",
  item: 10,
  quantity: 0,
  context: [],
  providableItemCode: 0,
};

/** Puts a player where they would be after enough missions. */
const setPoints = Effect.fnUntraced(function* (player: TestPlayer, points: number, runId = RUN.id) {
  yield* player.call("StarPass.getPassStatus");
  const { db } = yield* Database;
  yield* db
    .update(passProgress)
    .set({ points })
    .where(and(eq(passProgress.playerId, player.id), eq(passProgress.runId, runId)));
});

const claimAttendance = Effect.fnUntraced(function* (player: TestPlayer, pass = PASS) {
  yield* player.call("Attendance.checkAttendance");
  const found = (yield* missionsOf(player)).find(
    ({ starPassID, category, status }) => starPassID === pass && category === 3 && status === 1,
  );
  assert.strictEqual(yield* codeOf(claimMission(player, found?.progressId)), GameCode.Ok);
});

const fillInventory = Effect.fnUntraced(function* (player: TestPlayer) {
  yield* (yield* Cards).create(
    player.id,
    Array.from({ length: 200 }, () => ({ cardCode: 1001, grade: 0, level: 1 }) as const),
  );
});

layer(TestApp)("Star passes", (it) => {
  it.effect("give points for missions, levels for points, and rewards for levels", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HeeJin");
        const first = yield* stateOf(player);
        assert.deepInclude(first, { tier: 1, experience: 0, premium: false });
        assert.strictEqual(first.tierRewards.length, 12);
        // A level without a free reward has nothing left to take
        assert.deepStrictEqual(first.tierRewards.slice(0, 3), [
          { tier: 1, freePassReward: false, premiumPassReward: false },
          { tier: 2, freePassReward: true, premiumPassReward: false },
          { tier: 3, freePassReward: false, premiumPassReward: false },
        ]);

        // Those of Thursday and of the first week, by the numbers in the game's table
        const list = yield* missionsOf(player);
        assert.deepStrictEqual(
          list.map(({ code, category, starPassID }) => [code, category, starPassID]),
          [
            [10_001 + THURSDAY * 2, 3, PASS],
            [10_002 + THURSDAY * 2, 3, PASS],
            [10_015, 4, PASS],
          ],
        );
        assert.strictEqual(
          yield* codeOf(claimMission(player, list[0]?.progressId)),
          GameCode.MissionUnavailable,
        );

        yield* playSong(player);
        const { invoke } = yield* playSong(player);
        assert.include(JSON.stringify(invoke), `"starPassID":${PASS}`);
        const [daily, , weekly] = yield* missionsOf(player);
        assert.deepInclude(daily, { status: 1, progress: 1 });
        assert.deepInclude(weekly, { status: 1, progress: 2 });

        assert.deepStrictEqual(yield* resultOf(claimMission(player, daily?.progressId), Claimed), {
          reward: [{ tag: "starPass", item: 60, quantity: 50, context: [{ starPassID: PASS }] }],
          previousTier: 1,
          currentTier: 1,
        });
        const claimed = yield* claimMission(player, weekly?.progressId);
        assert.deepInclude(claimed.result, { previousTier: 1, currentTier: 3 });
        assert.include(JSON.stringify(claimed.invoke), '"status":2');
        assert.strictEqual(
          yield* codeOf(claimMission(player, weekly?.progressId)),
          GameCode.MissionUnavailable,
        );
        // They only pay through the pass
        assert.strictEqual(
          yield* codeOf(player.call("Mission.getMissionReward", daily?.progressId)),
          GameCode.MissionUnavailable,
        );
        assert.deepInclude(yield* stateOf(player), { tier: 3, experience: 250 });

        const { rhythmPoints } = yield* getPlayer(player.id);
        const [points] = yield* rewardsOf(claimLevel(player, 1));
        assert.deepInclude(points, { item: 10, quantity: 1_000 });
        assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, rhythmPoints + 1_000);
        const [pack] = yield* rewardsOf(claimLevel(player, 3));
        assert.deepInclude(pack, { item: 0, quantity: 5 });
        const { tierRewards } = yield* stateOf(player);
        assert.deepStrictEqual(
          tierRewards.filter(({ freePassReward }) => freePassReward).map(({ tier }) => tier),
          [1, 2, 3],
        );
      }),
    ),
  );

  it.effect("only give a reward once, for a level that is reached, to those who may have it", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HyunJin");
        yield* setPoints(player, 150);
        const before = (yield* getPlayer(player.id)).rhythmPoints;
        const codes = yield* Effect.all(
          Array.from({ length: 5 }, () => codeOf(claimLevel(player, 1))),
          { concurrency: "unbounded" },
        );
        assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 1);
        assert.strictEqual(codes.filter((code) => code === GameCode.PassRewardTaken).length, 4);
        assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, before + 1_000);
        assert.strictEqual(yield* codeOf(claimAll(player)), GameCode.PassRewardTaken);

        for (const [level, isPremium] of [
          [3, false],
          [1, true],
          // Without a free reward, or no level at all
          [2, false],
          [0, false],
          [13, false],
        ] as const)
          assert.strictEqual(
            yield* codeOf(claimLevel(player, level, isPremium)),
            GameCode.Generic,
            `${level} ${isPremium}`,
          );
      }),
    ),
  );

  it.effect("change the daily missions at midnight in Korea, and keep those of weeks", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HaSeul");
        yield* playSong(player);
        yield* player.call("Attendance.checkAttendance");
        const thursday = yield* missionsOf(player);
        assert.deepStrictEqual(
          thursday.map(({ status, progress }) => [status, progress]),
          [
            [1, 1],
            [1, 1],
            [0, 1],
          ],
        );

        // The clock of the game can be a bit ahead, so it can already have those of the next day
        yield* TestClock.setTime(midnightAfter(0) - 3_000);
        assert.strictEqual((yield* missionsOf(player)).length, 5);
        yield* TestClock.setTime(midnightAfter(0) + 3_000);
        assert.strictEqual((yield* missionsOf(player)).length, 5);
        yield* TestClock.setTime(midnightAfter(0) + 10_000);
        const friday = yield* missionsOf(player);
        assert.deepStrictEqual(
          friday.map(({ code, progress }) => [code, progress]),
          [
            [10_001 + 5 * 2, 0],
            [10_002 + 5 * 2, 0],
            [10_015, 1],
          ],
        );
        // What was not claimed is lost
        assert.strictEqual(
          yield* codeOf(claimMission(player, thursday[0]?.progressId)),
          GameCode.MissionUnavailable,
        );

        // The second week begins on the next Thursday, with the missions of the first one still there
        yield* TestClock.setTime(midnightAfter(6) - 10_000);
        assert.strictEqual((yield* missionsOf(player)).length, 3);
        yield* TestClock.setTime(midnightAfter(6) + 10_000);
        const next = yield* missionsOf(player);
        assert.deepStrictEqual(
          next.map(({ code, progress }) => [code, progress]),
          [
            [10_001 + THURSDAY * 2, 0],
            [10_002 + THURSDAY * 2, 0],
            [10_015, 1],
            [10_016, 0],
          ],
        );
        // The same missions as a week ago, and still new ones
        assert.notInclude(
          thursday.slice(0, 2).map(({ progressId }) => progressId),
          next[0]?.progressId,
        );
        assert.strictEqual(next[2]?.progressId, thursday[2]?.progressId);
      }),
    ),
  );

  it.effect("sell levels for diamonds, up to the last one", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("YeoJin");
        yield* setPoints(player, 130);
        yield* setPlayer(player.id, { diamonds: 250 });
        for (const level of [0, 1, 2, 5, 13])
          assert.strictEqual(yield* codeOf(buyLevel(player, level)), GameCode.Generic, `${level}`);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 250);

        // The points they have on their level come along
        const { starPassStatus } = yield* resultOf(
          buyLevel(player, 4),
          Schema.Struct({ starPassStatus: State }),
        );
        assert.deepInclude(starPassStatus, { starPassID: PASS, tier: 4, experience: 330 });
        assert.strictEqual(starPassStatus.tierRewards.length, 12);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 50);

        yield* setPlayer(player.id, { diamonds: 5_000 });
        yield* buyLevel(player, 12);
        assert.deepInclude(yield* stateOf(player), { tier: 12, experience: 1_130 });
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 5_000 - 800);
        assert.strictEqual(yield* codeOf(buyLevel(player, 13)), GameCode.Generic);
      }),
    ),
  );

  it.effect("fill the bar of the last level, and stop there", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("ViVi");
        yield* setPoints(player, 1_190);
        yield* playSong(player);
        const [mission] = yield* missionsOf(player);
        const claimed = yield* claimMission(player, mission?.progressId);
        assert.deepInclude(claimed.result, { previousTier: 12, currentTier: 12 });
        assert.deepInclude(yield* stateOf(player), { tier: 12, experience: 1_200 });
        // The game keeps it in 16 bits
        yield* setPoints(player, 1_000_000);
        const { experience } = yield* stateOf(player);
        assert.isAtMost(experience, MOST_POINTS);
      }),
    ),
  );

  it.effect("open the premium side for diamonds, with the levels up to 10", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("KimLip");
        // The game can only take points from the shop after a mission
        yield* claimAttendance(player);
        yield* setPoints(player, 130);
        yield* setPlayer(player.id, { diamonds: 999 });
        assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.NotEnoughDiamonds);
        assert.isFalse((yield* stateOf(player)).premium);

        yield* setPlayer(player.id, { diamonds: 2_500 });
        assert.deepStrictEqual(yield* resultOf(player.call("Store.getBuyCount"), Schema.Any), []);
        assert.deepStrictEqual(yield* resultOf(buyPremium(player), RewardList), [
          { tag: "starPass", item: 60, quantity: 770, context: [{ starPassID: PASS }] },
        ]);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 1_500);
        assert.deepInclude(yield* stateOf(player), { tier: 10, experience: 900, premium: true });

        // Only once, and the shop shows it as sold out
        assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.SoldOut);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 1_500);
        const counts = yield* resultOf(player.call("Store.getBuyCount"), Schema.Array(Schema.Any));
        assert.deepInclude(counts[0], {
          recommendStoreCode: offerOf(),
          buyCnt: 1,
          cardpackStoreCode: -1,
        });

        // Everything up to level 10 at once: 8 packs of points, 10 times 20 diamonds and a pack of cards
        const rewards = yield* rewardsOf(claimAll(player));
        assert.deepStrictEqual(
          rewards.map(({ item, quantity }) => [item, quantity]),
          [
            [10, 8_000],
            [9, 200],
            [0, 5],
          ],
        );
        assert.strictEqual(yield* codeOf(claimAll(player)), GameCode.PassRewardTaken);
        assert.strictEqual(yield* codeOf(claimLevel(player, 11, true)), GameCode.Generic);
      }),
    ),
  );

  it.effect("only send points for the premium side to a game that can take them", () =>
    fromTheStart(
      Effect.gen(function* () {
        const other: StarPass = { ...PLAY_PASS, code: 5 };
        const second: EventRun = { ...RUN, id: 2, event: 5 };
        yield* run([RUN, second], [PLAY_PASS, other]);
        const buyAs = Effect.fnUntraced(function* (
          name: string,
          prepare: (player: TestPlayer) => ReturnType<typeof claimAttendance>,
        ) {
          const player = yield* newPlayer(name);
          yield* setPlayer(player.id, { diamonds: 1_000 });
          yield* prepare(player);
          const [reply] = yield* resultOf(buyPremium(player), RewardList);
          // It opens in any case
          assert.deepInclude(yield* stateOf(player), { tier: 10, premium: true });
          return reply?.item;
        });
        // The game looks at the pass that was opened last, whichever that is
        assert.strictEqual(yield* buyAs("None", () => Effect.void), 10);
        assert.strictEqual(yield* buyAs("One", (player) => claimAttendance(player)), 10);
        const claimBoth = Effect.fnUntraced(function* (player: TestPlayer) {
          yield* claimAttendance(player);
          yield* claimAttendance(player, gameCodeOf(second));
        });
        assert.strictEqual(yield* buyAs("Both", claimBoth), 60);

        // It forgets the levels when it starts again
        const player = yield* newPlayer("Later");
        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* claimBoth(player);
        yield* TestClock.adjust("1 minute");
        const again = yield* player.relogin;
        assert.deepStrictEqual(yield* resultOf(buyPremium(again), RewardList), [
          { tag: "starPass", item: 10, quantity: 0, context: [] },
        ]);
      }),
    ),
  );

  it.effect("leave players where they are who buy it later", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("JinSoul");
        yield* setPoints(player, 1_050);
        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* claimAll(player);
        yield* claimAttendance(player);
        yield* setPoints(player, 1_050);
        // No points, which the game takes as a sign to look at the pass again
        const [nothing] = yield* resultOf(buyPremium(player), RewardList);
        assert.deepInclude(nothing, { item: 60, quantity: 0 });
        assert.deepInclude(yield* stateOf(player), { tier: 11, experience: 1_050, premium: true });
        // Only what is new
        const rewards = yield* rewardsOf(claimAll(player));
        assert.deepStrictEqual(
          rewards.map(({ item, quantity }) => [item, quantity]),
          [[9, 220]],
        );
      }),
    ),
  );

  it.effect("end with a choice between cards, which waits in the mailbox", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Choerry");
        yield* setPoints(player, 1_100);
        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* buyPremium(player);
        const { result } = yield* claimLevel(player, 12, true);
        assert.deepStrictEqual(result, {
          reward: [
            { tag: "starPass", item: 95, quantity: 1, context: [], providableItemCode: 30_060 },
          ],
        });
        const messages = yield* resultOf(
          player.call("PostBox.getMessageList"),
          Schema.Array(Schema.Struct({ provideItem: Schema.Int })),
        );
        assert.deepStrictEqual(messages, [{ provideItem: 95 }]);
      }),
    ),
  );

  it.effect("send cards to the mailbox if there is no room, and still answer with something", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Yves");
        yield* setPoints(player, 200);
        yield* claimLevel(player, 1);
        yield* fillInventory(player);
        const { code, result, invoke } = yield* claimAll(player);
        assert.strictEqual(code, GameCode.Ok);
        assert.deepStrictEqual(result, {
          reward: [NOTHING],
        });
        assert.include(
          invoke.map(({ method }) => method),
          "exceedMaxCardInventory",
        );
        const messages = yield* resultOf(
          player.call("PostBox.getMessageList"),
          Schema.Array(Schema.Struct({ quantity: Schema.Int })),
        );
        assert.deepStrictEqual(messages, [{ quantity: 5 }]);
        assert.strictEqual(yield* codeOf(claimLevel(player, 3)), GameCode.PassRewardTaken);
      }),
    ),
  );

  it.effect("can be on together, each with its own points", () =>
    fromTheStart(
      Effect.gen(function* () {
        const other: StarPass = { ...PLAY_PASS, code: 5, weekly: [], premiumPrice: 400 };
        const second: EventRun = { ...RUN, id: 2, event: 5 };
        yield* run([RUN, second], [PLAY_PASS, other]);
        const player = yield* newPlayer("GoWon");
        assert.deepStrictEqual(
          (yield* statesOf(player)).map(({ starPassID }) => starPassID),
          [PASS, gameCodeOf(second)],
        );
        yield* playSong(player);
        const list = yield* missionsOf(player);
        assert.deepStrictEqual(
          list.map(({ code, starPassID, progress }) => [code, starPassID, progress]),
          [
            [10_009, PASS, 1],
            [10_010, PASS, 0],
            [10_015, PASS, 1],
            [10_025, gameCodeOf(second), 1],
            [10_026, gameCodeOf(second), 0],
          ],
        );
        const { result } = yield* claimMission(player, list[3]?.progressId);
        assert.include(JSON.stringify(result), `${gameCodeOf(second)}`);
        assert.strictEqual((yield* stateOf(player)).experience, 0);
        assert.strictEqual((yield* stateOf(player, gameCodeOf(second))).experience, 50);

        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* buyPremium(player, offerOf(second, other));
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 600);
        assert.deepStrictEqual(
          (yield* statesOf(player)).map(({ premium }) => premium),
          [false, true],
        );
      }),
    ),
  );

  it.effect(
    "end with everything that nobody took, and start from nothing when they run again",
    () =>
      fromTheStart(
        Effect.gen(function* () {
          const again: EventRun = {
            ...RUN,
            id: 2,
            startsAt: "1970-01-20T00:00",
            endsAt: "1970-01-30T00:00",
          };
          yield* run([RUN, again]);
          const player = yield* newPlayer("Hyeju");
          yield* setPoints(player, 500);
          yield* setPlayer(player.id, { diamonds: 5_000 });
          yield* buyPremium(player);
          yield* playSong(player);
          const [mission] = yield* missionsOf(player);

          yield* TestClock.setTime(Date.UTC(1970, 0, 15, 5));
          for (const ended of [
            player.call("StarPass.getPassStatus"),
            claimLevel(player, 1),
            claimAll(player),
            buyLevel(player, 12),
            claimMission(player, mission?.progressId),
          ])
            assert.strictEqual(yield* codeOf(ended), GameCode.NoStarPass);
          assert.deepStrictEqual(yield* missionsOf(player), []);
          assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.ProductUnavailable);
          assert.strictEqual(
            yield* codeOf(buyPremium(player, offerOf(again))),
            GameCode.ProductUnavailable,
          );
          assert.strictEqual((yield* getPlayer(player.id)).diamonds, 4_000);

          yield* TestClock.setTime(Date.UTC(1970, 0, 20));
          assert.deepInclude(yield* stateOf(player, gameCodeOf(again)), {
            tier: 1,
            experience: 0,
            premium: false,
          });
          yield* buyPremium(player, offerOf(again));
          assert.strictEqual((yield* getPlayer(player.id)).diamonds, 3_000);
        }),
      ),
  );

  it.effect("wait for the next login of players whose game does not know them", () =>
    fromTheStart(
      Effect.gen(function* () {
        const player = yield* newPlayer("Chuu");
        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* TestClock.adjust("1 minute");
        yield* run();
        assert.strictEqual(
          yield* codeOf(player.call("StarPass.getPassStatus")),
          GameCode.NoStarPass,
        );
        assert.deepStrictEqual(yield* missionsOf(player), []);
        assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.ProductUnavailable);
        const again = yield* player.relogin;
        assert.strictEqual((yield* statesOf(again)).length, 1);
      }),
    ),
  );

  it.effect("stay in the player's game if staff end them early, but give nothing any more", () =>
    fromTheStart(
      Effect.gen(function* () {
        const other: EventRun = { ...RUN, id: 2, event: 5 };
        const passes = [PLAY_PASS, { ...PLAY_PASS, code: 5 }];
        yield* run([RUN, other], passes);
        const player = yield* newPlayer("Orbit");
        yield* setPlayer(player.id, { diamonds: 5_000 });
        yield* setPoints(player, 250);
        yield* player.call("Attendance.checkAttendance");
        const before = yield* missionsOf(player);
        yield* TestClock.adjust("1 minute");
        yield* run([other], passes);

        // The pass can still be open there, and needs its levels and missions
        assert.deepStrictEqual(
          (yield* statesOf(player)).map(({ starPassID, tier }) => [starPassID, tier]),
          [
            [PASS, 3],
            [gameCodeOf(other), 1],
          ],
        );
        yield* playSong(player);
        const after = yield* missionsOf(player);
        assert.strictEqual(after.length, before.length);
        const [song, attended] = after;
        assert.deepInclude(song, { starPassID: PASS, progress: 0 });
        assert.deepInclude(attended, { starPassID: PASS, status: 1 });
        const { diamonds } = yield* getPlayer(player.id);
        for (const ended of [
          claimMission(player, attended?.progressId),
          claimLevel(player, 1),
          claimAll(player),
          buyLevel(player, 4),
        ])
          assert.strictEqual(yield* codeOf(ended), GameCode.NoStarPass);
        assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.ProductUnavailable);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, diamonds);

        // The other one is still there, and the next login only knows that
        assert.include(
          after.filter(({ progress }) => progress > 0).map(({ starPassID }) => starPassID),
          gameCodeOf(other),
        );
        assert.deepStrictEqual(
          (yield* statesOf(yield* player.relogin)).map(({ starPassID }) => starPassID),
          [gameCodeOf(other)],
        );
      }),
    ),
  );

  it.effect("pay for a mission what the player's game shows, also if staff change it", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Seoyeon");
        const [song] = yield* missionsOf(player);
        yield* TestClock.adjust("1 minute");
        const [, ...days] = PLAY_PASS.daily;
        // All songs are gone, and the attendance reward is worth more
        yield* run(
          [RUN],
          [
            {
              ...PLAY_PASS,
              daily: [[], ...days].map((missions) =>
                missions.slice(1).map((mission) => ({ ...mission, points: 500 })),
              ),
            },
          ],
        );
        yield* claimAttendance(player);
        yield* playSong(player);
        assert.strictEqual(yield* codeOf(claimMission(player, song?.progressId)), GameCode.Ok);
        assert.strictEqual((yield* stateOf(player)).experience, 30 + 50);
        const again = yield* player.relogin;
        assert.deepStrictEqual(
          (yield* missionsOf(again)).map(({ category, status }) => [category, status]),
          [
            [3, 2],
            [4, 0],
          ],
        );
      }),
    ),
  );

  it.effect("that changed bring the player's game the new one before they give anything", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Loossemble");
        yield* setPoints(player, 250);
        yield* setPlayer(player.id, { diamonds: 2_000 });
        yield* TestClock.adjust("1 minute");
        const [first, ...others] = PLAY_PASS.levels;
        if (first === undefined) return assert.fail("there are levels");
        const longer = { ...PLAY_PASS, levels: [{ ...first, points: 300 }, ...others] };
        yield* run([RUN], [{ ...longer, premiumPrice: 900 }]);

        // The game keeps the levels it knows until it starts again
        assert.strictEqual((yield* stateOf(player)).tier, 3);
        for (const refused of [claimLevel(player, 1), claimAll(player), buyLevel(player, 4)])
          assert.strictEqual(yield* codeOf(refused), GameCode.Generic);
        assert.strictEqual(yield* codeOf(buyPremium(player)), GameCode.ProductUnavailable);

        const again = yield* player.relogin;
        assert.strictEqual((yield* stateOf(again)).tier, 1);
        yield* buyPremium(again);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 1_100);
        assert.deepInclude(yield* stateOf(again), { tier: 10, experience: 1_100 });
      }),
    ),
  );

  it.effect("count cards from any source, and never let the game buy one for real money", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        yield* TestClock.setTime(midnightAfter(6));
        const player = yield* newPlayer("ARTMS");
        yield* receiveCards(
          player,
          Array.from({ length: 5 }, () => ({ cardCode: 1001, grade: 0 })),
        );
        const list = yield* missionsOf(player);
        assert.deepInclude(list.at(-1), { code: 10_016, status: 1, progress: 5 });
        for (const step of ["Begin", "Check"])
          assert.strictEqual(
            yield* codeOf(player.call(`StarPass.buyPremiumPass${step}`, PASS, "3.12.4", 2)),
            GameCode.ProductUnavailable,
          );
        assert.isFalse((yield* stateOf(player)).premium);
      }),
    ),
  );
});
