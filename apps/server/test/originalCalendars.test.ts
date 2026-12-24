import { assert, layer } from "@effect/vitest";
import { catalogNames } from "@sslo/content/boxes";
import {
  type AttendanceCalendar,
  ORIGINAL_COMEBACK,
  ORIGINAL_WELCOME,
} from "@sslo/content/calendars";
import { type EventRun, gameCodeOf, PERIOD } from "@sslo/content/events";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { Prize } from "@sslo/content/prizes";
import { readCatalog } from "@sslo/database/catalog";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calendarEdits, WELCOME } from "../src/content/calendarTables.ts";
import { calendarLook, makePassLooks, makeRewardLooks } from "../src/content/rewardLooks.ts";
import { Rows, type Table } from "../src/content/tables.ts";
import { makeTextBook } from "../src/content/textBook.ts";
import { prizeByIcon, prizeByName } from "../src/economy/originalPrizes.ts";
import { publish } from "./originalCatalog.ts";
import {
  codeOf,
  hasGameFiles,
  newPlayer,
  resultOf,
  RetailApp,
  RewardList,
  setPlayer,
} from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");

const readFile = <A, I>(path: string, schema: Schema.Codec<A, I>): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    readFileSync(join(REPOSITORY, path), "utf8"),
  );
/** The dump is the game as it was. */
const table = <A, I>(name: string, row: Schema.Codec<A, I>): ReadonlyArray<A> =>
  hasGameFiles ? readFile(`content/dump/tables/${name}.json`, Schema.Array(row)) : [];
const catalogRows = (name: Table) => readFile(`work/catalog/${name}.json`, Rows.to);

const { Int } = Schema;
const originalDays = table(
  "EventAttendanceData",
  Schema.Struct({
    attendanceGroup: Int,
    days: Int,
    rewardIcon1: Int,
    rewardQuantity1: Int,
    rewardQuantityShow1: Schema.Boolean,
  }),
);
const daysOf = (group: number) =>
  originalDays
    .filter(({ attendanceGroup }) => attendanceGroup === group)
    .toSorted((one, other) => one.days - other.days);
const giftsOf = (group: number) =>
  daysOf(group).map(({ rewardIcon1, rewardQuantity1 }) => [
    prizeByIcon(rewardIcon1, rewardQuantity1),
  ]);

/** The calendars of events, by the numbers of their days in the game's table. */
const GROUP_OF = new Map([
  [1, 1],
  [4, 3],
]);

/** A picture for a pack of 10 with room for the number. No reward of the original game had it. */
const NORMAL_PACK = 1515;

const readCalendars = Effect.map(readCatalog(), ({ catalog }) => ({
  catalog,
  calendars: catalog.events.filter(
    (event): event is AttendanceCalendar => event.kind === "calendar",
  ),
}));

/** One after the other, because only one can be on. */
const RUNS = [...GROUP_OF.keys()].map((event, index): EventRun => {
  const month = `1970-0${index + 1}`;
  return {
    id: index + 1,
    kind: "calendar",
    event,
    startsAt: `${month}-01T00:00`,
    endsAt: `${month}-25T00:00`,
  };
});
const DAY = 24 * 60 * 60 * 1000;

layer(RetailApp)("The calendars of the retail seed", (it) => {
  it.effect.skipIf(!hasGameFiles)("have every day and gift of the originals", () =>
    Effect.gen(function* () {
      const { calendars } = yield* readCalendars;
      assert.deepStrictEqual(
        calendars.map(({ code, days }) => [code, days.length]),
        [
          [1, 10],
          [4, 15],
        ],
      );
      for (const { code, days, name, description, help } of calendars) {
        const gifts: ReadonlyArray<ReadonlyArray<Prize>> = days;
        assert.deepStrictEqual(gifts, giftsOf(GROUP_OF.get(code) ?? 0), name.english);
        for (const text of [description.english, description.korean, help.english, help.korean]) {
          assert.notMatch(text ?? "", /KST|까지|14 days|2 weeks|2주|14일|Unknown/, `${code}`);
          assert.isAtMost(text?.split(PERIOD).length ?? 0, 2);
        }
        const all = [description, help].map(({ english }) => english).join("");
        assert.include(all, PERIOD, `${code}`);
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("give all of it, one day after the other", () =>
    Effect.gen(function* () {
      const { catalog, calendars } = yield* readCalendars;
      yield* publish({ ...ORIGINAL_CONTENT, events: RUNS, lastEventId: 2 }, catalog);
      const newcomer = yield* newPlayer("HeeJin");
      yield* setPlayer(newcomer.id, { cardSlotsBought: 500 });
      for (const [index, run] of RUNS.entries()) {
        yield* TestClock.setTime(index * 31 * DAY);
        const player = yield* newcomer.relogin;
        const [calendar] = calendars.filter(({ code }) => code === run.event);
        const group = gameCodeOf(run);
        for (const [day, gifts] of calendar?.days.entries() ?? []) {
          yield* TestClock.setTime((index * 31 + day) * DAY);
          yield* codeOf(player.call("Attendance.checkEventAttendanceInfo", `[${group}]`));
          const given = yield* resultOf(
            player.call("Attendance.newAndComebackAttendance", 0, group, day + 1),
            RewardList,
          );
          assert.strictEqual(given.length, gifts.length, `day ${day + 1} of ${run.event}`);
          assert.strictEqual(
            given[0]?.quantity,
            daysOf(GROUP_OF.get(run.event) ?? 0)[day]?.rewardQuantity1,
          );
        }
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("look as they did, and never open a shop", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCalendars;
      const book = makeTextBook(catalogRows("lcd"));
      const { welcome, comeback } = ORIGINAL_CONTENT;
      const edits = calendarEdits(
        {
          content: {
            ...ORIGINAL_CONTENT,
            events: RUNS,
            welcome: { ...welcome, isOn: true },
            comeback: { ...comeback, isOn: true },
          },
          catalog,
          publishedAt: 0,
        },
        {
          addressOf: (path) => path,
          texts: book,
          looks: makeRewardLooks([], catalogNames(catalog)),
          passLooks: makePassLooks(catalogRows("fpr"), catalogRows("ppr")),
        },
      );
      const rowsOf = (name: Table) =>
        edits
          .filter((edit) => edit.table === name)
          .reduce((rows, { edit }) => edit(rows), catalogRows(name));

      // The gifts for new and returning players are the original ones, so the game has all of their words
      assert.deepStrictEqual(book.added, []);
      const [before] = catalogRows("amt").filter(({ code }) => code === WELCOME.code);
      const [after] = rowsOf("amt").filter(({ code }) => code === WELCOME.code);
      assert.deepStrictEqual({ ...after, EndAt: 0 }, { ...before, EndAt: 0 });

      // The pictures differ, because the original row had those of other packs
      const words = new Map(catalogRows("lcd").map(({ code, enUS }) => [code, enUS]));
      const giftsIn = ([row]: ReturnType<typeof catalogRows>) =>
        [1, 2, 3, 4, 5, 6, 7].map((day) => [
          row?.[`iconType${day}`],
          words.get(Schema.decodeUnknownSync(Int)(row?.[`localeName${day}`])),
          row?.[`quantity${day}`],
        ]);
      assert.deepStrictEqual(giftsIn(rowsOf("cad")), giftsIn(catalogRows("cad")));

      const days = rowsOf("eat");
      for (const name of ["amt", "eat", "cad"] as const) {
        const rows = rowsOf(name);
        const [example = {}] = catalogRows(name);
        for (const row of rows) assert.sameMembers(Object.keys(row), Object.keys(example), name);
        const codes = rows.map(({ code }) => code);
        assert.strictEqual(new Set(codes).size, codes.length, name);
        assert.isAtMost(Math.max(...codes), 32_767, name);
      }
      assert.isFalse(days.some(({ popupStoreType }) => popupStoreType));

      const icons = new Set(readFile("work/catalog/erd.json", Rows.to).map(({ code }) => code));
      const hasNumber = new Map(
        originalDays.map((day) => [day.rewardIcon1, day.rewardQuantityShow1]),
      );
      const groups = [
        ...RUNS.map((run) => [gameCodeOf(run), GROUP_OF.get(run.event) ?? 0] as const),
        [WELCOME.group, WELCOME.group] as const,
      ];
      for (const [group, original] of groups) {
        const shown = days.filter(({ attendanceGroup }) => attendanceGroup === group);
        const originals = daysOf(original);
        assert.strictEqual(shown.length, originals.length);
        for (const [index, day] of originals.entries()) {
          const row = shown[index];
          assert.deepInclude(row, { days: day.days, rewardQuantity1: day.rewardQuantity1 });
          const icon = Schema.decodeUnknownSync(Int)(row?.rewardIcon1);
          assert.isTrue(icons.has(icon));
          // Some pictures of packs have the number in them. We use the others where there are both
          assert.strictEqual(row?.rewardQuantityShow1, hasNumber.get(icon) ?? true);
          const prize = prizeByIcon(day.rewardIcon1, day.rewardQuantity1);
          if (icon === NORMAL_PACK) assert.deepInclude(prize, { pack: "normal", size: 10 });
          else assert.deepStrictEqual(prizeByIcon(icon, day.rewardQuantity1), prize);
        }
      }
    }),
  );
});

layer(RetailApp)("The original gifts for players", (it) => {
  it.effect.skipIf(!hasGameFiles)("are those of the game's files", () =>
    Effect.sync(() => {
      const days: ReadonlyArray<ReadonlyArray<Prize>> = ORIGINAL_WELCOME.days;
      assert.deepStrictEqual(days, giftsOf(WELCOME.group));
      const [row] = table("ComebackAttendanceData", Schema.Record(Schema.String, Schema.Json));
      const number = Schema.decodeUnknownSync(Int);
      const gifts: ReadonlyArray<Prize> = ORIGINAL_COMEBACK.gifts;
      assert.deepStrictEqual(
        gifts,
        [1, 2, 3, 4, 5, 6, 7].map((day) =>
          prizeByName(number(row?.[`localeName${day}`]), number(row?.[`quantity${day}`])),
        ),
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)("are all given", () =>
    Effect.gen(function* () {
      const { welcome, comeback } = ORIGINAL_CONTENT;
      yield* publish({
        ...ORIGINAL_CONTENT,
        welcome: { ...welcome, isOn: true },
        comeback: { ...comeback, isOn: true },
      });
      const player = yield* newPlayer("HyunJin");
      yield* setPlayer(player.id, { cardSlotsBought: 500 });
      for (const [day, gifts] of welcome.days.entries()) {
        yield* TestClock.setTime(day * DAY);
        yield* player.call("Attendance.getNewAndComebackAttendanceInfo", 1, "[2]");
        const given = yield* resultOf(
          player.call("Attendance.newAndComebackAttendance", 1, WELCOME.group, day + 1),
          RewardList,
        );
        assert.strictEqual(given.length, gifts.length, `day ${day + 1}`);
      }
      for (const [day, gift] of comeback.gifts.entries()) {
        yield* TestClock.setTime((60 + day) * DAY);
        const { take } = yield* resultOf(
          (yield* player.relogin).call("Attendance.comebackAttendanceGetAndTake"),
          Schema.Struct({ take: RewardList }),
        );
        assert.deepInclude(take[0], { tag: `comeback-${day + 1}` });
        assert.strictEqual(take[0]?.quantity, calendarLook(gift).quantity);
      }
    }),
  );
});
