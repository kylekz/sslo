import {
  type CollectingEvent,
  type EventRun,
  gameCodeOf,
  isRunning,
  isRunOf,
} from "@sslo/content/events";
import { Database } from "@sslo/database/Database";
import { collectingProgress, plays } from "@sslo/database/schema";
import type { Difficulty } from "@sslo/database/types";
import { and, eq, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Equal, Layer } from "effect";
import { Cards } from "../cards/Cards.ts";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { Rewards } from "../economy/Rewards.ts";
import { Wallet } from "../economy/Wallet.ts";
import { GameCode, GameError, refuse } from "../game/GameError.ts";
import * as KoreanTime from "../KoreanTime.ts";
import type { Player } from "../players/Players.ts";

/** The game puts items on this many notes, on easy, normal and hard. These are `gcd` 3001 to 3003 in its tables. */
export const ITEMS_IN_SONG = { 0: 10, 1: 20, 2: 30 } as const satisfies Record<Difficulty, number>;

/** What the player wants to open, and how they pay for it. */
export type Opening = "normal" | "premium_free" | "premium_for_items" | "premium_for_diamonds";

type Price = { readonly items: number; readonly diamonds: number };

const priceOf = (opening: Opening, { normalBox, premiumBox }: CollectingEvent): Price => {
  switch (opening) {
    case "normal":
      return { items: normalBox.price, diamonds: 0 };
    case "premium_free":
      return { items: 0, diamonds: 0 };
    case "premium_for_items":
      return { items: premiumBox.price, diamonds: 0 };
    case "premium_for_diamonds":
      return { items: 0, diamonds: premiumBox.diamonds };
  }
};

/** The clock of the game can be ahead of ours. */
const TOLERANCE = 5_000;
const HOUR = 60 * 60 * 1000;

type Progress = Omit<typeof collectingProgress.$inferSelect, "playerId" | "runId">;

const NOTHING: Progress = {
  items: 0,
  normalOpenedAt: null,
  premiumOpenedAt: null,
  premiumOpened: 0,
};

/** The collecting event of a publication that is on at some moment. The schedule never has two at once. */
export const collectingAt = (
  { content, catalog }: Pick<Revision, "content" | "catalog">,
  time: number,
): { readonly run: EventRun; readonly event: CollectingEvent } | undefined => {
  const run = content.events.find(
    (candidate) => candidate.kind === "collecting" && isRunning(candidate, time),
  );
  const event = run && catalog.events.find((candidate) => isRunOf(run, candidate));
  return run && event?.kind === "collecting" ? { run, event } : undefined;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const live = yield* LiveContent;
  const wallet = yield* Wallet;
  const rewards = yield* Rewards;
  const cards = yield* Cards;

  /**
   * The event that is on, or undefined if the player's game does not show it. It only knows the dates that were
   * published when it started.
   */
  const running = Effect.gen(function* () {
    const { epochMilliseconds } = yield* DateTime.now;
    const now = collectingAt(yield* live.current, epochMilliseconds);
    const shown = collectingAt(yield* live.atLogin, epochMilliseconds);
    return now === undefined || now.run.id !== shown?.run.id
      ? undefined
      : { ...now, shown: shown.event };
  });

  const find = Effect.fnUntraced(function* (playerId: number, runId: number) {
    const [found] = yield* db
      .select()
      .from(collectingProgress)
      .where(and(eq(collectingProgress.playerId, playerId), eq(collectingProgress.runId, runId)));
    return found ?? NOTHING;
  }, Effect.orDie);

  /** How many premium boxes the player opened today. */
  const countToday = ({ premiumOpenedAt, premiumOpened }: Progress, now: DateTime.Zoned): number =>
    premiumOpenedAt !== null && premiumOpenedAt >= KoreanTime.startOfDay(now) ? premiumOpened : 0;

  /** What the player has of an event. Nothing if it is not on for them. */
  const status = Effect.fn("Collecting.status")(function* (playerId: number, gameCode: number) {
    const found = yield* running;
    if (found === undefined || gameCodeOf(found.run) !== gameCode)
      return { ...NOTHING, openedToday: 0 };
    const progress = yield* find(playerId, found.run.id);
    return { ...progress, openedToday: countToday(progress, yield* KoreanTime.now) };
  });

  /** Adds the items from a song, and returns how many the player has now. */
  const collect = Effect.fn("Collecting.collect")(function* (
    playerId: number,
    {
      id,
      difficulty,
      startedAt,
    }: Pick<typeof plays.$inferSelect, "id" | "difficulty" | "startedAt">,
    claimed: number,
  ) {
    const found = yield* running;
    if (found === undefined) return 0;
    // The game puts items on the notes while the song loads
    const eventItems = isRunning(found.run, startedAt.getTime())
      ? Math.min(claimed, ITEMS_IN_SONG[difficulty])
      : 0;
    if (eventItems === 0) return (yield* find(playerId, found.run.id)).items;
    yield* db.update(plays).set({ eventItems }).where(eq(plays.id, id)).pipe(Effect.orDie);
    const [progress] = yield* db
      .insert(collectingProgress)
      .values({ playerId, runId: found.run.id, items: eventItems })
      .onConflictDoUpdate({
        target: [collectingProgress.playerId, collectingProgress.runId],
        set: { items: sql`${collectingProgress.items} + excluded.items` },
      })
      .returning()
      .pipe(Effect.orDie);
    return progress?.items ?? (yield* Effect.die("insert returned nothing"));
  });

  /**
   * Opens a box by the same rules as the game: a premium one is free if none was opened today or the wait is over, and
   * until then it costs items or diamonds. Each way counts for the limit of the day, and starts the wait again.
   */
  const open = Effect.fn("Collecting.open")(function* (
    player: Player,
    gameCode: number,
    opening: Opening,
  ) {
    const found = yield* running;
    if (found === undefined || gameCodeOf(found.run) !== gameCode)
      return yield* new GameError({
        code: GameCode.EventOver,
        reason: `event ${gameCode} is not on`,
      });
    const { run, event, shown } = found;
    const { normalBox, premiumBox } = event;
    // The game takes diamonds by the price it shows. A restart brings it the new one
    if (!Equal.equals([normalBox, premiumBox], [shown.normalBox, shown.premiumBox]))
      return yield* refuse(`the boxes of event ${gameCode} have changed`);
    if (!(yield* cards.hasRoom(player, 1))) return yield* refuse("no room for any card");

    const now = yield* KoreanTime.now;
    const progress = yield* find(player.id, run.id);
    const openedToday = countToday(progress, now);
    if (opening !== "normal" && openedToday >= premiumBox.perDay)
      return yield* refuse(`${openedToday} premium boxes were opened today`);
    const waited = now.epochMilliseconds - (progress.premiumOpenedAt?.getTime() ?? 0);
    const isWaiting = openedToday > 0 && waited + TOLERANCE < premiumBox.hours * HOUR;
    if (opening === "premium_free" && isWaiting)
      return yield* refuse("the next free box is not ready");

    const reason = `event:${gameCode}`;
    const price = priceOf(opening, event);
    if (progress.items < price.items) return yield* refuse(`not enough items for ${reason}`);
    yield* wallet.spend(player, "diamond", price.diamonds, reason);
    const items = progress.items - price.items;
    const openedAt = DateTime.toDateUtc(now);
    const change: Partial<Progress> =
      opening === "normal"
        ? { items, normalOpenedAt: openedAt }
        : { items, premiumOpenedAt: openedAt, premiumOpened: openedToday + 1 };
    yield* db
      .insert(collectingProgress)
      .values({ playerId: player.id, runId: run.id, ...change })
      .onConflictDoUpdate({
        target: [collectingProgress.playerId, collectingProgress.runId],
        set: change,
      })
      .pipe(Effect.orDie);
    const options = (opening === "normal" ? normalBox : premiumBox).contents;
    const received = yield* rewards.give(
      player,
      "collectEvent",
      [{ kind: "box", options }],
      reason,
    );
    return { received, items };
  });

  return { status, collect, open };
});

/** Events in which players collect an item in songs and open boxes with it. */
export class Collecting extends Context.Service<Collecting, Effect.Success<typeof make>>()(
  "@sslo/server/events/Collecting",
) {
  static readonly layer = Layer.effect(Collecting, make);
}
