import { assert, layer } from "@effect/vitest";
import { type CollectingEvent, gameCodeOf } from "@sslo/content/events";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { minuteAt } from "@sslo/content/koreanDays";
import { Database } from "@sslo/database/Database";
import { collectingProgress, ledger, plays, rolls } from "@sslo/database/schema";
import { and, eq, sql } from "drizzle-orm";
import { DateTime, Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { GameCode } from "../src/game/GameError.ts";
import { CANDLES, ORIGINAL_CATALOG, publish } from "./originalCatalog.ts";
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

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The ways to open a box, by the numbers of the game. */
const NORMAL = 5;
const FREE = 6;
const FOR_ITEMS = 7;
const FOR_DIAMONDS = 8;

let lastRun = 0;

/** Publishes an event that is on from now, or from some hours later. Returns the game's number for it. */
const runEvent = Effect.fnUntraced(function* (
  { from = 0, to = 21 * 24 }: { readonly from?: number; readonly to?: number } = {},
  event: CollectingEvent = CANDLES,
) {
  const now = (yield* DateTime.now).epochMilliseconds;
  const run = {
    id: ++lastRun,
    kind: "collecting",
    event: event.code,
    startsAt: minuteAt(now + from * HOUR),
    endsAt: minuteAt(now + to * HOUR),
  } as const;
  yield* publish(
    { ...ORIGINAL_CONTENT, events: [run], lastEventId: run.id },
    { ...ORIGINAL_CATALOG, events: [event] },
  );
  return gameCodeOf(run);
});

const Info = Schema.Struct({
  ticketCount: Schema.Int,
  normalCreatedAt: Schema.NullOr(Schema.Int),
  premiumCreatedAt: Schema.NullOr(Schema.Int),
  premiumTodayCount: Schema.Int,
});
const infoOf = (player: TestPlayer, event: number) =>
  resultOf(player.call("Promotion.getCollectEventInfo", event), Info);

const Opened = Schema.Struct({ receiveItem: RewardList, ticketCount: Schema.Int });
const open = (player: TestPlayer, event: number, box: number) =>
  player.call("Promotion.playGotcha", event, box);

const Total = Schema.Struct({ ticketCount: Schema.Int });
/** The score is low enough for a hundred notes of any difficulty. */
const collect = (player: TestPlayer, options: Parameters<typeof playSong>[1]) =>
  Effect.map(
    resultOf(playSong(player, { score: 100_000, ...options }), Total),
    ({ ticketCount }) => ticketCount,
  );

/** Gives the player enough of everything that only the event decides. */
const newCollector = Effect.fnUntraced(function* (nickname: string, items = 0) {
  const { db } = yield* Database;
  const player = yield* newPlayer(nickname);
  yield* setPlayer(player.id, { headphones: 100, diamonds: 1_000, cardSlotsBought: 1_000 });
  if (items > 0)
    yield* db.insert(collectingProgress).values({ playerId: player.id, runId: lastRun, items });
  return player;
});

/** Goes to a time of the next day in Korea. */
const goTo = Effect.fnUntraced(function* (hour: number) {
  const { epochMilliseconds: now } = yield* DateTime.now;
  const midnight = Math.ceil((now + 9 * HOUR) / DAY) * DAY - 9 * HOUR;
  yield* TestClock.setTime(midnight + hour * HOUR);
});

layer(TestApp)("Collected items", (it) => {
  it.effect("add up over songs, with a limit for each difficulty", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("HeeJin");
      assert.strictEqual(yield* collect(player, { eventItems: 4 }), 4);
      assert.strictEqual(yield* collect(player, { eventItems: 99 }), 4 + 10);
      assert.strictEqual(yield* collect(player, { eventItems: 99, difficulty: 1 }), 14 + 20);
      assert.strictEqual(yield* collect(player, { eventItems: 99, difficulty: 2 }), 34 + 30);
      assert.strictEqual(yield* collect(player, { eventItems: 0 }), 64);
      assert.deepStrictEqual(yield* infoOf(player, event), {
        ticketCount: 64,
        normalCreatedAt: null,
        premiumCreatedAt: null,
        premiumTodayCount: 0,
      });

      const { db } = yield* Database;
      const songs = yield* db
        .select({ items: plays.eventItems })
        .from(plays)
        .where(eq(plays.playerId, player.id))
        .orderBy(plays.id);
      assert.deepStrictEqual(
        songs.map(({ items }) => items),
        [4, 10, 20, 30, 0],
      );
    }),
  );

  it.effect("count once when the game repeats a result", () =>
    Effect.gen(function* () {
      yield* runEvent();
      const player = yield* newCollector("HyunJin");
      const { musicID } = yield* resultOf(
        player.call("Game.stageStart", 1, 0, 0, false),
        Schema.Struct({ musicID: Schema.Int }),
      );
      yield* TestClock.adjust("60 seconds");
      const result = [musicID, 900_000, 0, 0, 0, 100, 100, 0, false, 8] as const;
      const finish = resultOf(player.call("Game.stageComplete", ...result), Total);
      assert.strictEqual((yield* finish).ticketCount, 8);
      assert.strictEqual((yield* finish).ticketCount, 8);
    }),
  );

  it.effect("do not come from rehearsals, or from results that are not possible", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("HaSeul");
      const { musicID } = yield* resultOf(
        player.call("Game.rehearsalStageStart", 1, 0, 0),
        Schema.Struct({ musicID: Schema.Int }),
      );
      yield* TestClock.adjust("60 seconds");
      const result = [musicID, 900_000, 0, 0, 0, 100, 100, 0, false, 8] as const;
      yield* resultOf(player.call("Game.rehearsalStageComplete", ...result), Total);
      assert.strictEqual(yield* collect(player, { eventItems: 8, seconds: 10 }), 0);
      assert.strictEqual((yield* infoOf(player, event)).ticketCount, 0);
    }),
  );

  it.effect("only come from songs that begin and end during the event", () =>
    Effect.gen(function* () {
      const event = yield* runEvent({ from: 1, to: 2 });
      const player = yield* newCollector("YeoJin");
      assert.strictEqual(yield* collect(player, { eventItems: 5 }), 0);
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.EventOver);

      yield* TestClock.adjust("58 minutes");
      assert.strictEqual(yield* collect(player, { eventItems: 5, seconds: 61 }), 0);
      assert.strictEqual(yield* collect(player, { eventItems: 5 }), 5);

      yield* TestClock.adjust("58 minutes");
      assert.strictEqual(yield* collect(player, { eventItems: 5, seconds: 61 }), 0);
      assert.strictEqual((yield* infoOf(player, event)).ticketCount, 0);
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.EventOver);
    }),
  );

  it.effect("start from nothing when the event runs again", () =>
    Effect.gen(function* () {
      yield* runEvent();
      const player = yield* newCollector("ViVi", 50);
      const again = yield* runEvent();
      const back = yield* player.relogin;
      assert.strictEqual((yield* infoOf(back, again)).ticketCount, 0);
      assert.strictEqual(yield* collect(back, { eventItems: 3 }), 3);
      const { db } = yield* Database;
      const isTheirs = eq(collectingProgress.playerId, player.id);
      assert.strictEqual(yield* db.$count(collectingProgress, isTheirs), 2);
    }),
  );
});

layer(TestApp)("Boxes of an event", (it) => {
  it.effect("open for items, as often as the player can pay", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const event = yield* runEvent();
      const player = yield* newCollector("KimLip", 15);
      const first = yield* resultOf(open(player, event, NORMAL), Opened);
      assert.strictEqual(first.ticketCount, 8);
      assert.deepInclude(first.receiveItem[0], { item: 10, quantity: 1_000 });
      const second = yield* resultOf(open(player, event, NORMAL), Opened);
      assert.strictEqual(second.ticketCount, 1);
      assert.strictEqual(yield* codeOf(open(player, event, NORMAL)), GameCode.Generic);

      const { epochMilliseconds: now } = yield* DateTime.now;
      assert.deepStrictEqual(yield* infoOf(player, event), {
        ticketCount: 1,
        normalCreatedAt: now,
        premiumCreatedAt: null,
        premiumTodayCount: 0,
      });
      const subject = `event:${event}`;
      const isTheirs = and(eq(rolls.playerId, player.id), eq(rolls.subject, subject));
      assert.strictEqual(yield* db.$count(rolls, isTheirs), 2);
      const isPaid = and(eq(ledger.playerId, player.id), eq(ledger.reason, subject));
      assert.strictEqual(yield* db.$count(ledger, isPaid), 2);
    }),
  );

  it.effect("are free after eight hours, and can be opened sooner for items or diamonds", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("JinSoul", 40);
      yield* goTo(1);
      const free = yield* resultOf(open(player, event, FREE), Opened);
      assert.strictEqual(free.ticketCount, 40);
      assert.strictEqual(free.receiveItem[0]?.quantity, 5);
      const { epochMilliseconds: openedAt } = yield* DateTime.now;
      assert.deepInclude(yield* infoOf(player, event), {
        premiumCreatedAt: openedAt,
        premiumTodayCount: 1,
      });

      yield* TestClock.adjust("7 hours");
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.Generic);
      assert.strictEqual((yield* resultOf(open(player, event, FOR_ITEMS), Opened)).ticketCount, 10);
      assert.strictEqual(yield* codeOf(open(player, event, FOR_ITEMS)), GameCode.Generic);

      // Paying started the wait again
      yield* TestClock.adjust("7 hours");
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.Generic);
      yield* resultOf(open(player, event, FOR_DIAMONDS), Opened);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 950);

      yield* TestClock.adjust("8 hours");
      yield* resultOf(open(player, event, FREE), Opened);
      assert.strictEqual((yield* infoOf(player, event)).premiumTodayCount, 4);
    }),
  );

  it.effect("stop at five premium ones a day, and start again at midnight in Korea", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("Choerry", 40);
      yield* goTo(22);
      yield* resultOf(open(player, event, FREE), Opened);
      for (let count = 0; count < 4; count++)
        yield* resultOf(open(player, event, FOR_DIAMONDS), Opened);
      for (const box of [FREE, FOR_ITEMS, FOR_DIAMONDS])
        assert.strictEqual(yield* codeOf(open(player, event, box)), GameCode.Generic);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 800);
      yield* resultOf(open(player, event, NORMAL), Opened);

      // Two hours are not enough for a free one, but the new day is
      yield* goTo(0);
      assert.strictEqual((yield* infoOf(player, event)).premiumTodayCount, 0);
      yield* resultOf(open(player, event, FREE), Opened);
      assert.strictEqual((yield* infoOf(player, event)).premiumTodayCount, 1);
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.Generic);
    }),
  );

  it.effect("cost nothing if the player cannot pay", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("Yves", 6);
      yield* setPlayer(player.id, { diamonds: 49 });
      for (const box of [NORMAL, FOR_ITEMS, FOR_DIAMONDS])
        assert.strictEqual(yield* codeOf(open(player, event, box)), GameCode.Generic);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 49);
      assert.deepInclude(yield* infoOf(player, event), { ticketCount: 6, premiumTodayCount: 0 });
      assert.notStrictEqual(yield* codeOf(open(player, event, 4)), GameCode.Ok);
    }),
  );

  it.effect("need room for a card, and send what does not fit to the mailbox", () =>
    Effect.gen(function* () {
      const cards = yield* Cards;
      const event = yield* runEvent();
      const player = yield* newCollector("GoWon", 40);
      yield* setPlayer(player.id, { cardSlotsBought: 0 });
      const { id } = player;
      const fill = Effect.fnUntraced(function* (rows: number) {
        yield* cards.create(
          id,
          Array.from({ length: rows }, () => ({ cardCode: 1002, grade: GRADE.C, level: 1 })),
        );
      });
      const Owned = Schema.Array(Schema.Unknown);
      const owned = (yield* resultOf(player.call("CardInventory.getCardList"), Owned)).length;
      yield* fill(199 - owned);

      const response = yield* open(player, event, FREE);
      assert.deepStrictEqual((yield* resultOf(Effect.succeed(response), Opened)).receiveItem, []);
      assert.deepStrictEqual(
        response.invoke.map(({ method }) => method),
        ["sendCardPackInPostBox", "exceedMaxCardInventory"],
      );
      const [message] = yield* resultOf(
        player.call("PostBox.getMessageList"),
        Schema.Array(Schema.Struct({ quantity: Schema.Int })),
      );
      assert.strictEqual(message?.quantity, 5);

      // The game says that there is no room before it asks
      yield* fill(1);
      assert.strictEqual(yield* codeOf(open(player, event, NORMAL)), GameCode.Generic);
      assert.strictEqual((yield* infoOf(player, event)).ticketCount, 40);
    }),
  );

  it.effect("open only once when the game asks twice at the same time", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("OliviaHye", 10);
      const twice = (box: number) =>
        Effect.map(
          Effect.all([codeOf(open(player, event, box)), codeOf(open(player, event, box))], {
            concurrency: "unbounded",
          }),
          (codes) => codes.toSorted((one, other) => one - other),
        );
      assert.deepStrictEqual(yield* twice(NORMAL), [GameCode.Generic, GameCode.Ok]);
      assert.deepStrictEqual(yield* twice(FREE), [GameCode.Generic, GameCode.Ok]);
      assert.deepInclude(yield* infoOf(player, event), { ticketCount: 3, premiumTodayCount: 1 });
    }),
  );
});

layer(TestApp)("An event that the player's game does not know", (it) => {
  it.effect("shows up nowhere until the next login", () =>
    Effect.gen(function* () {
      const player = yield* newCollector("Chuu");
      yield* TestClock.adjust("1 minute");
      const event = yield* runEvent();
      assert.strictEqual(yield* collect(player, { eventItems: 9 }), 0);
      assert.strictEqual((yield* infoOf(player, event)).ticketCount, 0);
      assert.strictEqual(yield* codeOf(open(player, event, FREE)), GameCode.EventOver);

      const back = yield* player.relogin;
      assert.strictEqual(yield* collect(back, { eventItems: 9 }), 9);
      assert.strictEqual(yield* codeOf(open(back, event, FREE)), GameCode.Ok);
    }),
  );

  it.effect("restarts the game when the boxes have changed since the login", () =>
    Effect.gen(function* () {
      yield* runEvent();
      const player = yield* newCollector("HeeJin2", 40);
      yield* TestClock.adjust("1 minute");
      lastRun -= 1;
      const cheaper = { ...CANDLES, normalBox: { ...CANDLES.normalBox, price: 5 } };
      const event = yield* runEvent({}, cheaper);
      assert.strictEqual(yield* codeOf(open(player, event, NORMAL)), GameCode.Generic);
      const back = yield* player.relogin;
      const { ticketCount } = yield* resultOf(open(back, event, NORMAL), Opened);
      assert.strictEqual(ticketCount, 35);
    }),
  );

  it.effect("is over at once when it leaves the schedule", () =>
    Effect.gen(function* () {
      const event = yield* runEvent();
      const player = yield* newCollector("Loona", 40);
      yield* TestClock.adjust("1 minute");
      yield* publish(ORIGINAL_CONTENT);
      assert.strictEqual(yield* codeOf(open(player, event, NORMAL)), GameCode.EventOver);
      assert.strictEqual(yield* collect(player, { eventItems: 9 }), 0);
    }),
  );
});

layer(TestApp)("A publication from before there were events", (it) => {
  it.effect("still works, and the next one can have an event", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      yield* TestClock.adjust("1 minute");
      const { epochMilliseconds: now } = yield* DateTime.now;
      const { events: _, lastEventId: __, ...content } = ORIGINAL_CONTENT;
      const { events: ___, ...catalog } = ORIGINAL_CATALOG;
      yield* db.execute(sql`
        insert into content_revisions (content, catalog, published_at)
        values (${JSON.stringify(content)}::jsonb, ${JSON.stringify(catalog)}::jsonb,
          ${new Date(now).toISOString()}::timestamptz)`);

      const player = yield* newCollector("HeeJin");
      assert.strictEqual(yield* collect(player, { eventItems: 9 }), 0);
      assert.strictEqual((yield* infoOf(player, 10_001)).ticketCount, 0);
      assert.strictEqual(yield* codeOf(open(player, 10_001, FREE)), GameCode.EventOver);

      const event = yield* runEvent();
      const back = yield* player.relogin;
      assert.strictEqual(yield* collect(back, { eventItems: 9 }), 9);
      assert.strictEqual(yield* codeOf(open(back, event, FREE)), GameCode.Ok);
    }),
  );
});
