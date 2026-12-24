import { assert, layer } from "@effect/vitest";
import {
  type AttendanceCalendar,
  ORIGINAL_COMEBACK,
  ORIGINAL_WELCOME,
} from "@sslo/content/calendars";
import { type EventRun, gameCodeOf } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { Database } from "@sslo/database/Database";
import { contentRevisions, ledger } from "@sslo/database/schema";
import { eq, gt, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { GameCode } from "../src/game/GameError.ts";
import type { GameResponse } from "../src/game/GameServer.ts";
import { ORIGINAL_CATALOG, PLAY_CALENDAR, publish } from "./originalCatalog.ts";
import {
  codeOf,
  getPlayer,
  login,
  newPlayer,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Midnight in Korea at the start of a day, counted from 1 for the first of January 1970. The clock starts at nine. */
const midnight = (day: number): number => (day - 1) * DAY - 9 * HOUR;
const goTo = (day: number, hour = 12) => TestClock.setTime(midnight(day) + hour * HOUR);

const RUN: EventRun = {
  id: 1,
  kind: "calendar",
  event: PLAY_CALENDAR.code,
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-01-11T14:00",
};
const CALENDAR = gameCodeOf(RUN);

const run = (
  events: GameContent["events"] = [RUN],
  calendars: ReadonlyArray<AttendanceCalendar> = [PLAY_CALENDAR],
) => publish({ ...ORIGINAL_CONTENT, events }, { ...ORIGINAL_CATALOG, events: calendars });

/** Each test starts with the original game, on the first day. */
const fromTheStart = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* TestClock.setTime(0);
    yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
    return yield* test;
  });

const Status = Schema.StructWithRest(
  Schema.Struct({ consecutiveCount: Schema.Int, endAt: Schema.Int }),
  [Schema.Record(Schema.String, Schema.Json)],
);
/** How many days are open, which of them are taken, and when it ends. */
const read = ({ consecutiveCount, endAt, ...flags }: typeof Status.Type) => ({
  open: consecutiveCount,
  taken: Array.from({ length: 30 }, (_, index) => index + 1).filter(
    (day) => flags[`isTakeReward${day}`] === true,
  ),
  endAt,
});

const EVENT = 0;
const WELCOME = 1;
const open = (player: TestPlayer, calendar = CALENDAR) =>
  player.call("Attendance.getEventAttendanceInfo", EVENT, calendar);
const statusOf = (player: TestPlayer, calendar = CALENDAR) =>
  Effect.map(resultOf(open(player, calendar), Status), read);
const claim = (player: TestPlayer, day: number, type = EVENT, group = CALENDAR) =>
  player.call("Attendance.newAndComebackAttendance", type, group, day);
const enterLobby = (player: TestPlayer) =>
  player.call("Attendance.checkEventAttendanceInfo", `[${CALENDAR}]`);

const taken = (response: ReturnType<typeof claim>) =>
  Effect.map(resultOf(response, RewardList), (rewards) =>
    rewards.map(({ tag, item, quantity }) => [tag, item, quantity]),
  );

layer(TestApp)("Calendars of events", (it) => {
  it.effect("give what each day holds, one day after the other", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HeeJin");
        const endAt = midnight(11) + 14 * HOUR;
        assert.deepStrictEqual(yield* statusOf(player), { open: 1, taken: [], endAt });
        const tag = "newAndComebackAttendance-event";
        assert.deepStrictEqual(yield* taken(claim(player, 1)), [[tag, 9, 15]]);
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 315);
        assert.deepStrictEqual(yield* statusOf(player), { open: 1, taken: [1], endAt });

        yield* goTo(2);
        assert.deepStrictEqual(yield* statusOf(player), { open: 2, taken: [1], endAt });
        assert.deepStrictEqual(yield* taken(claim(player, 2)), [
          [tag, 10, 2_000],
          [tag, 0, 5],
        ]);
        yield* goTo(3);
        yield* open(player);
        assert.deepStrictEqual(yield* taken(claim(player, 3)), [[tag, 2, 1]]);
        yield* goTo(4);
        yield* open(player);
        // The card to choose waits in the mailbox
        assert.deepStrictEqual(yield* taken(claim(player, 4)), [[tag, 95, 1]]);

        // Every day is open, so nothing more is counted
        yield* goTo(5);
        assert.deepStrictEqual(yield* statusOf(player), { open: 4, taken: [1, 2, 3, 4], endAt });
        const { db } = yield* Database;
        const [diamonds] = yield* db
          .select({ change: ledger.change })
          .from(ledger)
          .where(eq(ledger.reason, `calendar:${RUN.id}:1`));
        assert.deepStrictEqual(diamonds, { change: 15 });
      }),
    ),
  );

  it.effect("wait for players who miss a day, and count the lobby", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HyunJin");
        const { code, result } = yield* enterLobby(player);
        assert.deepStrictEqual({ code, result }, { code: GameCode.Ok, result: [] });
        yield* enterLobby(player);
        yield* goTo(4);
        yield* enterLobby(player);
        yield* goTo(5);
        // Three days, and the gifts of all of them are still there
        assert.deepInclude(yield* statusOf(player), { open: 3, taken: [] });
        assert.strictEqual((yield* taken(claim(player, 1))).length, 1);
        assert.strictEqual((yield* taken(claim(player, 3))).length, 1);
        assert.deepInclude(yield* statusOf(player), { open: 3, taken: [1, 3] });
      }),
    ),
  );

  it.effect("open the next day at midnight in Korea", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HaSeul");
        const openDays = Effect.map(statusOf(player), (status) => status.open);
        yield* TestClock.setTime(midnight(2) - 1);
        assert.strictEqual(yield* openDays, 1);
        yield* TestClock.setTime(midnight(2));
        assert.strictEqual(yield* openDays, 2);
        // In Europe and America it is still the day before
        yield* TestClock.setTime(midnight(3) - 1);
        assert.strictEqual(yield* openDays, 2);
      }),
    ),
  );

  it.effect("give nothing twice, too early or too late", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run([{ ...RUN, startsAt: "1970-01-02T00:00" }]);
        const player = yield* newPlayer("YeoJin");
        const isOver = Effect.gen(function* () {
          assert.strictEqual(yield* codeOf(claim(player, 1)), GameCode.CalendarOver);
          assert.strictEqual(yield* codeOf(enterLobby(player)), GameCode.Ok);
        });
        yield* isOver;

        yield* goTo(2);
        yield* open(player);
        const codes = yield* Effect.all([claim(player, 1), claim(player, 1)], {
          concurrency: "unbounded",
        });
        assert.sameMembers(
          codes.map(({ code }) => code),
          [GameCode.Ok, GameCode.AlreadyAttended],
        );
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 315);
        for (const day of [0, 2, 5, 31])
          assert.strictEqual(yield* codeOf(claim(player, day)), GameCode.Generic);
        assert.strictEqual(yield* codeOf(claim(player, 1, 2)), GameCode.Generic);

        yield* goTo(3);
        yield* open(player);
        yield* TestClock.setTime(midnight(11) + 14 * HOUR);
        yield* isOver;
        assert.strictEqual(yield* codeOf(claim(player, 2)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("start again for everyone when they run again", () =>
    fromTheStart(
      Effect.gen(function* () {
        const again = { ...RUN, id: 2, startsAt: RUN.endsAt, endsAt: "1970-02-01T00:00" };
        yield* run([RUN, again]);
        const player = yield* newPlayer("ViVi");
        yield* open(player);
        yield* claim(player, 1);
        yield* goTo(20);
        assert.deepInclude(yield* statusOf(player, gameCodeOf(again)), { open: 1, taken: [] });
        assert.strictEqual(yield* codeOf(claim(player, 1)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("are what the player's game shows", () =>
    fromTheStart(
      Effect.gen(function* () {
        const before = yield* newPlayer("KimLip");
        yield* TestClock.adjust("1 minute");
        yield* run();
        // Published after the login, so the game has no such calendar
        assert.strictEqual(yield* codeOf(open(before)), GameCode.CalendarOver);
        assert.strictEqual(yield* codeOf(enterLobby(before)), GameCode.Ok);
        yield* TestClock.adjust("1 minute");
        const player = { ...before, ...(yield* before.relogin) };
        assert.deepInclude(yield* statusOf(player), { open: 1, taken: [] });

        // Another gift only comes with the next start of the game
        yield* TestClock.adjust("1 minute");
        const [, ...others] = PLAY_CALENDAR.days;
        const other = [{ kind: "currency", currency: "headphone", quantity: 7 }] as const;
        yield* run([RUN], [{ ...PLAY_CALENDAR, days: [other, ...others] }]);
        const tag = "newAndComebackAttendance-event";
        assert.deepStrictEqual(yield* taken(claim(player, 1)), [[tag, 9, 15]]);
      }),
    ),
  );

  it.effect("stay open in the game if staff end them, but no longer count or pay", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("GoWon");
        const other = yield* newPlayer("Chuu");
        const before = yield* statusOf(player);
        // Both ways to end one early
        for (const events of [[{ ...RUN, endsAt: "1970-01-01T10:00" }], []]) {
          yield* TestClock.adjust("1 hour");
          yield* run(events);
          // The game asks again at midnight while the window is open, and would load forever after an error
          yield* TestClock.adjust("1 day");
          assert.deepStrictEqual(yield* statusOf(player), before);
          assert.strictEqual(yield* codeOf(claim(player, 1)), GameCode.CalendarOver);
          assert.strictEqual(yield* codeOf(enterLobby(player)), GameCode.Ok);
        }
        // Somebody who opens it for the first time then
        assert.deepInclude(yield* statusOf(other), { open: 1, taken: [] });
        assert.strictEqual(yield* codeOf(claim(other, 1)), GameCode.CalendarOver);

        const again = { ...player, ...(yield* player.relogin) };
        assert.strictEqual(yield* codeOf(open(again)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("send cards to the mailbox if they do not fit", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("JinSoul");
        yield* enterLobby(player);
        yield* goTo(2);
        yield* enterLobby(player);
        yield* goTo(3);
        yield* enterLobby(player);
        yield* setPlayer(player.id, { cardSlotsBought: -200 });
        const tag = "newAndComebackAttendance-event";
        assert.deepStrictEqual(yield* taken(claim(player, 2)), [[tag, 10, 2_000]]);
        const { result, invoke } = yield* claim(player, 3);
        assert.deepStrictEqual(result, []);
        assert.deepInclude(invoke, { method: "exceedMaxCardInventory", params: [] });
        const messages = yield* resultOf(
          player.call("PostBox.getMessageList"),
          Schema.Array(Schema.Struct({ quantity: Schema.Int })),
        );
        assert.deepStrictEqual(messages, [{ quantity: 1 }, { quantity: 5 }]);
      }),
    ),
  );
});

/** Replies that a server with nothing switched on has always given. */
const NOTHING: GameResponse = { code: GameCode.Ok, result: [], invoke: [] };

const methodsOf = ({ invoke }: GameResponse) => invoke.map(({ method }) => method);

layer(TestApp)("The calendar for new players", (it) => {
  const ON = { ...ORIGINAL_CONTENT, welcome: { ...ORIGINAL_WELCOME, isOn: true } };
  const ask = (player: TestPlayer) =>
    player.call("Attendance.getNewAndComebackAttendanceInfo", WELCOME, "[2]");
  const statuses = (player: TestPlayer) =>
    Effect.map(resultOf(ask(player), Schema.Array(Status)), (all) => all.map(read));

  it.effect("is off until staff switch it on", () =>
    fromTheStart(
      Effect.gen(function* () {
        const player = yield* newPlayer("HeeJin");
        assert.deepStrictEqual(yield* ask(player), NOTHING);
        assert.deepStrictEqual(yield* enterLobby(player), NOTHING);
        assert.strictEqual(yield* codeOf(claim(player, 1, WELCOME, 2)), GameCode.CalendarOver);
        const { result } = yield* login(player.guest);
        assert.deepInclude(result, { userType: 1 });
      }),
    ),
  );

  it.effect("is off in publications from before there was one, which have no news either", () =>
    fromTheStart(
      Effect.gen(function* () {
        const { db } = yield* Database;
        const id = yield* publish(ON, { ...ORIGINAL_CATALOG, events: [PLAY_CALENDAR] });
        yield* db.execute(sql`
          update content_revisions
          set content = content - 'welcome' - 'comeback', catalog = catalog - 'news'
          where id = ${id}`);
        const player = yield* newPlayer("JinSoul");
        assert.deepStrictEqual(yield* ask(player), NOTHING);
        assert.deepStrictEqual(yield* player.call("Promotion.getNewsData", 0), NOTHING);
        yield* goTo(100);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
      }),
    ),
  );

  it.effect("has its gifts for 14 days after signing up", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* publish(ON);
        yield* TestClock.setTime(midnight(1) + 23 * HOUR);
        const player = yield* newPlayer("HyunJin");
        const endAt = midnight(15);
        assert.deepStrictEqual(yield* statuses(player), [{ open: 1, taken: [], endAt }]);
        const tag = "newAndComebackAttendance-new";
        assert.deepStrictEqual(yield* taken(claim(player, 1, WELCOME, 2)), [[tag, 2, 1]]);
        yield* goTo(9);
        assert.deepStrictEqual(yield* statuses(player), [{ open: 2, taken: [1], endAt }]);
        assert.deepStrictEqual(yield* taken(claim(player, 2, WELCOME, 2)), [[tag, 10, 10_000]]);

        yield* TestClock.setTime(endAt - 1);
        assert.deepStrictEqual(yield* statuses(player), [{ open: 3, taken: [1, 2], endAt }]);
        yield* TestClock.setTime(endAt);
        assert.deepStrictEqual(yield* ask(player), NOTHING);
        assert.strictEqual(yield* codeOf(claim(player, 3, WELCOME, 2)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("comes and goes with a new start of the game", () =>
    fromTheStart(
      Effect.gen(function* () {
        const before = yield* newPlayer("HaSeul");
        yield* TestClock.adjust("1 minute");
        yield* publish(ON);
        assert.deepStrictEqual(yield* ask(before), NOTHING);
        yield* TestClock.adjust("1 minute");
        const player = { ...before, ...(yield* before.relogin) };
        assert.strictEqual((yield* statuses(player)).length, 1);
        yield* TestClock.adjust("1 minute");
        yield* publish(ORIGINAL_CONTENT);
        // An open window would stop without it, and the button in the lobby is gone after its end
        yield* goTo(2);
        const endAt = midnight(2) + 12 * HOUR;
        assert.deepStrictEqual(yield* statuses(player), [{ open: 1, taken: [], endAt }]);
        assert.strictEqual(yield* codeOf(claim(player, 1, WELCOME, 2)), GameCode.CalendarOver);
        const after = { ...player, ...(yield* player.relogin) };
        assert.deepStrictEqual(yield* ask(after), NOTHING);
      }),
    ),
  );
});

layer(TestApp)("Gifts for returning players", (it) => {
  const ON = { ...ORIGINAL_CONTENT, comeback: { ...ORIGINAL_COMEBACK, isOn: true } };
  const PUSHES = ["refreshAccessToken", "comebackAttendanceAvailable"];
  const Comeback = Schema.Struct({
    status: Schema.StructWithRest(Schema.Struct({ endAt: Schema.Int }), [
      Schema.Record(Schema.String, Schema.Json),
    ]),
    take: RewardList,
  });
  const ask = (player: TestPlayer) => player.call("Attendance.comebackAttendanceGetAndTake");
  const giftOf = (player: TestPlayer) =>
    Effect.map(resultOf(ask(player), Comeback), ({ status, take }) => ({
      taken: [1, 2, 3, 4, 5, 6, 7].filter((day) => status[`isTakeReward${day}`] === true),
      endAt: status.endAt,
      take: take.map(({ tag, item, quantity }) => [tag, item, quantity]),
    }));

  it.effect("are off until staff switch them on", () =>
    fromTheStart(
      Effect.gen(function* () {
        const player = yield* newPlayer("HeeJin");
        yield* goTo(100);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
        const again = yield* player.relogin;
        assert.strictEqual(yield* codeOf(ask(again)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("come after 30 days without a login, one a day", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* publish(ON);
        const player = yield* newPlayer("HyunJin");
        // 29 days are not enough, and each login starts the wait again
        yield* goTo(30);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
        yield* goTo(59, 23);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
        yield* goTo(89, 0);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), PUSHES);

        const first = yield* player.relogin;
        const endAt = midnight(89 + 14);
        assert.deepStrictEqual(yield* giftOf(first), {
          taken: [1],
          endAt,
          take: [["comeback-1", 29, 5]],
        });
        assert.strictEqual(yield* codeOf(ask(first)), GameCode.AlreadyAttended);
        // The second login of the day brings nothing
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);

        // A missed day costs nothing
        yield* goTo(91);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), PUSHES);
        const second = yield* player.relogin;
        assert.deepStrictEqual(yield* giftOf(second), {
          taken: [1, 2],
          endAt,
          take: [["comeback-2", 9, 50]],
        });
        assert.strictEqual((yield* getPlayer(player.id)).diamonds, 350);

        yield* TestClock.setTime(endAt);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
        const late = yield* player.relogin;
        assert.strictEqual(yield* codeOf(ask(late)), GameCode.CalendarOver);
      }),
    ),
  );

  it.effect("end after the seventh, and start again after another long time", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* publish(ON);
        const player = yield* newPlayer("HaSeul");
        for (let day = 0; day < 7; day++) {
          yield* goTo(50 + day);
          const { take } = yield* giftOf(yield* player.relogin);
          assert.strictEqual(take[0]?.[0], `comeback-${day + 1}`);
        }
        yield* goTo(57);
        assert.deepStrictEqual(methodsOf(yield* login(player.guest)), ["refreshAccessToken"]);
        assert.strictEqual(yield* codeOf(ask(yield* player.relogin)), GameCode.AlreadyAttended);
        yield* goTo(90);
        assert.deepInclude(yield* giftOf(yield* player.relogin), { taken: [1] });
      }),
    ),
  );

  it.effect("never leave the list empty, because the lobby would stop", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* publish(ON);
        const player = yield* newPlayer("YeoJin");
        yield* goTo(50);
        yield* setPlayer(player.id, { cardSlotsBought: -200 });
        const { take } = yield* giftOf(yield* player.relogin);
        assert.deepStrictEqual(take, [["comeback-1", 10, 0]]);
      }),
    ),
  );
});
