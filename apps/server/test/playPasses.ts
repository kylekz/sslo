import { type EventRun, gameCodeOf } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { passOffers } from "@sslo/content/offers";
import type { StarPass } from "@sslo/content/passes";
import { Database } from "@sslo/database/Database";
import { contentRevisions, passProgress } from "@sslo/database/schema";
import { and, eq, gt } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { ORIGINAL_CATALOG, PLAY_PASS, publish } from "./originalCatalog.ts";
import { resultOf, RewardList, type TestPlayer } from "./TestApp.ts";

/** For two weeks. The clock of a test starts at nine in the morning in Korea. */
export const RUN: EventRun = {
  id: 1,
  kind: "star_pass",
  event: PLAY_PASS.code,
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-01-15T14:00",
};
export const PASS = gameCodeOf(RUN);
export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

/** Midnight in Korea at the end of a day, counted from 0 for the first of January. */
export const midnightAfter = (day: number): number => day * DAY + 15 * HOUR;

export const run = (
  events: GameContent["events"] = [RUN],
  passes: ReadonlyArray<StarPass> = [PLAY_PASS],
) => publish({ ...ORIGINAL_CONTENT, events }, { ...ORIGINAL_CATALOG, events: passes });

export const offerOf = (event: EventRun = RUN, pass: StarPass = PLAY_PASS): number =>
  passOffers({ content: { events: [event] }, catalog: { events: [pass] } })[0]?.code ?? 0;

/** Each test starts with the original game, on the first day. */
export const fromTheStart = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* TestClock.setTime(0);
    yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
    return yield* test;
  });

export const PassState = Schema.Struct({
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
export const statesOf = (player: TestPlayer) =>
  resultOf(player.call("StarPass.getPassStatus"), Schema.Array(PassState));
export const stateOf = (player: TestPlayer, pass = PASS) =>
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
export const missionsOf = (player: TestPlayer) =>
  resultOf(player.call("StarPass.getMissionList"), Schema.Array(Mission));

export const claimMission = (player: TestPlayer, progressId = 0) =>
  player.call("StarPass.getMissionReward", progressId);
export const claimLevel = (player: TestPlayer, level: number, isPremium = false, pass = PASS) =>
  player.call("StarPass.getTierReward", level, isPremium, pass);
export const claimAll = (player: TestPlayer, pass = PASS) =>
  player.call("StarPass.getTierRewardAll", pass);
export const buyLevel = (player: TestPlayer, level: number, pass = PASS) =>
  player.call("StarPass.buyTier", level, pass);
export const buyPremium = (player: TestPlayer, offer = offerOf()) =>
  player.call("Store.buyRecommendItem", offer, 0);

const Rewards = Schema.Struct({ reward: RewardList });
export const rewardsOf = (response: ReturnType<TestPlayer["call"]>) =>
  Effect.map(resultOf(response, Rewards), ({ reward }) => reward);

/** Puts a player where they would be after enough missions. */
export const setPoints = Effect.fnUntraced(function* (
  player: TestPlayer,
  points: number,
  runId = RUN.id,
) {
  yield* player.call("StarPass.getPassStatus");
  const { db } = yield* Database;
  yield* db
    .update(passProgress)
    .set({ points })
    .where(and(eq(passProgress.playerId, player.id), eq(passProgress.runId, runId)));
});

export const fillInventory = Effect.fnUntraced(function* (player: TestPlayer) {
  yield* (yield* Cards).create(
    player.id,
    Array.from({ length: 200 }, () => ({ cardCode: 1001, grade: 0, level: 1 }) as const),
  );
});
