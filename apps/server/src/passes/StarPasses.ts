import { type EventRun, gameCodeOf, isRunning } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import { type PassOffer, passOffers } from "@sslo/content/offers";
import {
  allPoints,
  levelAt,
  type PassLevel,
  PREMIUM_LEVEL,
  type StarPass,
  thresholdsOf,
} from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { missionProgress, passProgress, passRewards } from "@sslo/database/schema";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Equal, Layer } from "effect";
import { LiveContent } from "../content/LiveContent.ts";
import { numberedPasses } from "../content/missionNumbers.ts";
import { Rewards } from "../economy/Rewards.ts";
import { passPointsView, RewardItem, rewardView } from "../economy/rewardView.ts";
import { Wallet } from "../economy/Wallet.ts";
import { CLOCK_TOLERANCE, isOn, isStillOn } from "../events/runs.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import { Missions } from "../missions/Missions.ts";
import type { Player } from "../players/Players.ts";

const TAG = "starPass";

/** For a reply without anything to show. The game does not go on after an empty list, and skips a reward of nothing. */
const NOTHING = rewardView(TAG, RewardItem.RhythmPoints, 0);

type Progress = Pick<
  typeof passProgress.$inferSelect,
  "runId" | "points" | "premiumAt" | "settledAt" | "createdAt"
>;
type Taken = Pick<typeof passRewards.$inferSelect, "runId" | "level" | "isPremium">;

/** A pass that is on, as the player's game shows it. */
type RunningPass = {
  readonly run: EventRun;
  readonly pass: StarPass;
  /** As it is published now, or null if staff ended it since the login. */
  readonly newest: StarPass | null;
};

/** What decides which rewards a player can have. */
type Standing = {
  readonly pass: StarPass;
  readonly progress: Pick<Progress, "points" | "premiumAt">;
  readonly taken: ReadonlyArray<Taken>;
};

/** What the player has in one run of a pass. */
type State = RunningPass & Standing & { readonly progress: Progress };

/** One of the two rewards of a level. */
type LevelReward = {
  readonly level: number;
  readonly isPremium: boolean;
  readonly prize: Prize;
};

const levelOf = ({ pass, progress }: Pick<Standing, "pass" | "progress">): number =>
  levelAt(pass.levels, progress.points);

const rewardsOf = ({ free, premium }: PassLevel, level: number): ReadonlyArray<LevelReward> => [
  ...(free === null ? [] : [{ level, isPremium: false, prize: free }]),
  { level, isPremium: true, prize: premium },
];

const hasTaken = (
  { taken }: Pick<Standing, "taken">,
  reward: Pick<LevelReward, "level" | "isPremium">,
): boolean =>
  taken.some(({ level, isPremium }) => level === reward.level && isPremium === reward.isPremium);

/** The rewards that the player has reached, but not taken. */
export const openRewards = (state: Standing): ReadonlyArray<LevelReward> =>
  state.pass.levels
    .slice(0, levelOf(state))
    .flatMap((level, index) => rewardsOf(level, index + 1))
    .filter(
      (reward) =>
        (!reward.isPremium || state.progress.premiumAt !== null) && !hasTaken(state, reward),
    );

/** What the game knows about a pass. The points are all that the player ever got, and not only those of this level. */
const view = (state: State) => {
  const { run, pass, progress } = state;
  return {
    starPassID: gameCodeOf(run),
    tier: levelOf(state),
    experience: Math.min(progress.points, allPoints(pass.levels)),
    premium: progress.premiumAt !== null,
    createdAt: progress.createdAt.getTime(),
    // The game marks a reward as taken in this list, so it needs every level
    tierRewards: pass.levels.map(({ free }, index) => ({
      tier: index + 1,
      // Otherwise the game would go on saying that there is something to take
      freePassReward: free === null || hasTaken(state, { level: index + 1, isPremium: false }),
      premiumPassReward: hasTaken(state, { level: index + 1, isPremium: true }),
    })),
  };
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;
  const missions = yield* Missions;
  const rewards = yield* Rewards;
  const wallet = yield* Wallet;

  /**
   * The passes that the player's game shows. It goes by its own tables, also if staff ended one since the login, and
   * cannot do without the state of a pass that is open.
   */
  const running = Effect.gen(function* () {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const newest = yield* live.current;
    const published = new Map(numberedPasses(newest).map(({ run, pass }) => [run.id, pass]));
    return numberedPasses(yield* live.atLogin)
      .filter(({ run }) => isOn(run, time))
      .map(({ run, pass }): RunningPass => ({
        run,
        pass,
        newest: isStillOn(run, newest, time) ? (published.get(run.id) ?? null) : null,
      }));
  });

  /** What the player has in a pass. Their first look at it is where it begins. */
  const read = Effect.fnUntraced(function* (playerId: number, found: RunningPass) {
    const { id: runId } = found.run;
    const isTheirs = and(eq(passProgress.playerId, playerId), eq(passProgress.runId, runId));
    const find = db.select().from(passProgress).where(isTheirs);
    let [progress] = yield* find;
    if (progress === undefined) {
      const createdAt = DateTime.toDateUtc(yield* DateTime.now);
      yield* db.insert(passProgress).values({ playerId, runId, createdAt }).onConflictDoNothing();
      [progress] = yield* find;
    }
    if (progress === undefined) return yield* Effect.die("insert returned nothing");
    // Staff made the pass longer after it had ended, so there can be something new to send at its next end
    if (progress.settledAt !== null && found.newest !== null)
      yield* db.update(passProgress).set({ settledAt: null }).where(isTheirs);
    const taken = yield* db
      .select()
      .from(passRewards)
      .where(and(eq(passRewards.playerId, playerId), eq(passRewards.runId, runId)));
    return { ...found, progress, taken } satisfies State;
  }, Effect.orDie);

  const over = (reason: string) => new GameError({ code: GameCode.NoStarPass, reason });

  /** The pass that a call is about. Fails if it is over, or if a restart would bring the player's game another one. */
  const find = Effect.fnUntraced(function* (playerId: number, gameCode: number) {
    const found = (yield* running).find(({ run }) => gameCodeOf(run) === gameCode);
    if (found === undefined || found.newest === null)
      return yield* over(`star pass ${gameCode} is not on`);
    const { pass, newest } = found;
    if (!Equal.equals([pass.levels, pass.levelPrice], [newest.levels, newest.levelPrice]))
      return yield* refuse(`star pass ${gameCode} has changed`);
    return yield* read(playerId, found);
  });

  const addPoints = Effect.fnUntraced(function* (
    playerId: number,
    { run, progress }: State,
    points: number,
    change: Partial<Pick<Progress, "premiumAt">> = {},
  ) {
    yield* db
      .update(passProgress)
      .set({ points: sql`${passProgress.points} + ${points}`, ...change })
      .where(and(eq(passProgress.playerId, playerId), eq(passProgress.runId, run.id)))
      .pipe(Effect.orDie);
    return { ...progress, ...change, points: progress.points + points };
  });

  /**
   * How far the player is in every pass that is on. The game waits forever for an empty list, so it has to be told that
   * there is none.
   */
  const status = Effect.fn("StarPasses.status")(function* (playerId: number) {
    const passes = yield* running;
    if (passes.length === 0) return yield* over("no pass is running");
    const states = yield* Effect.forEach(passes, (found) => read(playerId, found));
    return states.map(view);
  });

  /** Claims a mission, whose reward are points. Returns the levels before and after, which the game compares. */
  const claimMission = Effect.fn("StarPasses.claimMission")(function* (
    player: Player,
    progressId: number,
  ) {
    const found = yield* running;
    if (found.length === 0) return yield* over("no pass is running");
    const claimed = yield* missions.claimPoints(player.id, progressId);
    const pass = found.find(({ run }) => run.id === claimed?.run.id);
    if (claimed === undefined || pass === undefined)
      return yield* over(`the star pass of mission ${progressId} is not on`);
    const { points, run } = claimed;
    const before = yield* read(player.id, pass);
    const progress = yield* addPoints(player.id, before, points);
    return {
      reward: [passPointsView(TAG, points, gameCodeOf(run))],
      previousTier: levelOf(before),
      currentTier: levelOf({ ...before, progress }),
    };
  });

  const giveRewards = Effect.fnUntraced(function* (
    player: Player,
    { run }: State,
    open: ReadonlyArray<LevelReward>,
  ) {
    const createdAt = DateTime.toDateUtc(yield* DateTime.now);
    yield* db
      .insert(passRewards)
      .values(
        open.map(({ level, isPremium }) => ({
          playerId: player.id,
          runId: run.id,
          level,
          isPremium,
          createdAt,
        })),
      )
      .pipe(Effect.orDie);
    const given = yield* rewards.give(
      player,
      TAG,
      open.map(({ prize }) => prize),
      `pass:${gameCodeOf(run)}`,
    );
    // The game does not mark anything as taken if the list is empty, because all cards are in the mailbox
    return given.length === 0 ? [NOTHING] : given;
  });

  const claimLevel = Effect.fn("StarPasses.claimLevel")(function* (
    player: Player,
    gameCode: number,
    level: number,
    isPremium: boolean,
  ) {
    const state = yield* find(player.id, gameCode);
    if (hasTaken(state, { level, isPremium }))
      return yield* new GameError({
        code: GameCode.PassRewardTaken,
        reason: `the reward of level ${level} is taken`,
      });
    const reward = openRewards(state).find(
      (open) => open.level === level && open.isPremium === isPremium,
    );
    if (reward === undefined) return yield* refuse(`level ${level} of ${gameCode} is not open`);
    return yield* giveRewards(player, state, [reward]);
  });

  const claimAll = Effect.fn("StarPasses.claimAll")(function* (player: Player, gameCode: number) {
    const state = yield* find(player.id, gameCode);
    const open = openRewards(state);
    if (open.length === 0)
      return yield* new GameError({
        code: GameCode.PassRewardTaken,
        reason: `there is nothing to take in ${gameCode}`,
      });
    return yield* giveRewards(player, state, open);
  });

  /** Takes the player to a higher level for diamonds. The points they have on their level come along. */
  const buyLevels = Effect.fn("StarPasses.buyLevels")(function* (
    player: Player,
    gameCode: number,
    target: number,
  ) {
    const state = yield* find(player.id, gameCode);
    const { levels, levelPrice } = state.pass;
    const level = levelOf(state);
    if (target <= level || target > levels.length)
      return yield* refuse(`nobody can buy level ${target} from level ${level}`);
    const reason = `passLevel:${gameCode}`;
    yield* wallet.spend(player, "diamond", (target - level) * levelPrice, reason);
    const thresholds = thresholdsOf(levels);
    const [from = 0, to = 0, next = Infinity] = [level - 1, target - 1, target].map(
      (index) => thresholds[index],
    );
    // Levels can also get shorter, and the player only pays for this one
    const points = Math.min(to + state.progress.points - from, next - 1);
    const progress = yield* addPoints(player.id, state, points - state.progress.points);
    return view({ ...state, progress });
  });

  /** The premium passes that the shop knows by these numbers. */
  const isOffer = Effect.fnUntraced(function* (code: number) {
    return passOffers(yield* live.atLogin).some((offer) => offer.code === code);
  });

  const findOffer = Effect.fnUntraced(function* (code: number) {
    const isIt = (offer: PassOffer) => offer.code === code;
    const now = passOffers(yield* live.current).find(isIt);
    const shown = passOffers(yield* live.atLogin).find(isIt);
    const { epochMilliseconds: time } = yield* DateTime.now;
    if (
      now !== undefined &&
      now.startsAt <= time &&
      time < now.endsAt &&
      now.price === shown?.price
    )
      return now;
    return yield* new GameError({
      code: GameCode.ProductUnavailable,
      reason: `premium pass ${code} is not on sale`,
    });
  });

  /**
   * Whether the game can take points that do not come from a mission. It compares the levels before and after, and only
   * knows them for a pass that had a mission claimed since the game started, until any pass begins or ends. Without
   * them, it never makes another call. It looks at the pass that was opened last, so every pass needs a claimed one.
   */
  const canTakePoints = Effect.fnUntraced(function* ({ id, lastLoginAt }: Player) {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const [login, soon] = [lastLoginAt.getTime(), time + CLOCK_TOLERANCE];
    const runs = numberedPasses(yield* live.atLogin)
      .map(({ run }) => run)
      .filter((run) => momentOf(run.startsAt) <= soon && login < momentOf(run.endsAt));
    if (!runs.every((run) => isRunning(run, login) && isRunning(run, soon))) return false;
    const claimed = yield* db
      .selectDistinct({ runId: missionProgress.runId })
      .from(missionProgress)
      .where(and(eq(missionProgress.playerId, id), gte(missionProgress.claimedAt, lastLoginAt)))
      .pipe(Effect.orDie);
    return runs.every((run) => claimed.some(({ runId }) => runId === run.id));
  });

  /**
   * Opens the premium side of a pass. As in the original game, the player is on level 10 at least, and stays where they
   * are if they are further. Points make the game ask for the state of the pass again, which opens the premium rewards
   * at once. If it cannot take any, it only notices with the next mission or level, or when it starts again.
   */
  const buyPremium = Effect.fn("StarPasses.buyPremium")(function* (player: Player, code: number) {
    const { run, price } = yield* findOffer(code);
    const gameCode = gameCodeOf(run);
    const state = yield* find(player.id, gameCode);
    if (state.progress.premiumAt !== null)
      return yield* new GameError({
        code: GameCode.SoldOut,
        reason: `the player has the premium pass ${gameCode}`,
      });
    yield* wallet.charge(player, "diamond", price, `passPremium:${gameCode}`);
    const { levels } = state.pass;
    const threshold = thresholdsOf(levels)[Math.min(PREMIUM_LEVEL, levels.length) - 1] ?? 0;
    const points = Math.max(threshold - state.progress.points, 0);
    const premiumAt = DateTime.toDateUtc(yield* DateTime.now);
    yield* addPoints(player.id, state, points, { premiumAt });
    return [(yield* canTakePoints(player)) ? passPointsView(TAG, points, gameCode) : NOTHING];
  });

  /** The offers for premium passes that the player bought, which the shop shows as sold out. */
  const boughtOffers = Effect.fn("StarPasses.boughtOffers")(function* (playerId: number) {
    const offers = passOffers(yield* live.atLogin);
    if (offers.length === 0) return [];
    const bought = yield* db
      .select({ runId: passProgress.runId })
      .from(passProgress)
      .where(and(eq(passProgress.playerId, playerId), isNotNull(passProgress.premiumAt)))
      .pipe(Effect.orDie);
    const runs = new Set(bought.map(({ runId }) => runId));
    return offers.filter(({ run }) => runs.has(run.id)).map(({ code }) => code);
  });

  return {
    status,
    claimMission,
    claimLevel,
    claimAll,
    buyLevels,
    isOffer,
    buyPremium,
    boughtOffers,
  };
});

/** Star passes: missions give points, points give levels, and each level has a free and a premium reward. */
export class StarPasses extends Context.Service<StarPasses, Effect.Success<typeof make>>()(
  "@sslo/server/passes/StarPasses",
) {
  static readonly layer = Layer.effect(StarPasses, make);
}
