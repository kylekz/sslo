import { assert, describe, it, layer } from "@effect/vitest";
import { boxNames, describeBox, ORIGINAL_BOXES } from "@sslo/content/boxes";
import { describePeriod, gameCodeOf, PERIOD } from "@sslo/content/events";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { englishPath } from "@sslo/content/pictures";
import { collectingEventOf } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { collectingEvents } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COLLECTING, eventEdits, eventTexts } from "../src/content/eventTables.ts";
import { makePassLooks, makeRewardLooks } from "../src/content/rewardLooks.ts";
import { makeTextBook } from "../src/content/textBook.ts";
import { ITEMS_IN_SONG } from "../src/events/Collecting.ts";
import { ORIGINAL_CATALOG } from "./originalCatalog.ts";
import { hasGameFiles, RetailApp } from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");

const readFile = <A, I>(path: string, schema: Schema.Codec<A, I>): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    readFileSync(join(REPOSITORY, path), "utf8"),
  );

const Others = [Schema.Record(Schema.String, Schema.Json)] as const;
const table = <A, I>(name: string, row: Schema.Codec<A, I>): ReadonlyArray<A> =>
  hasGameFiles ? readFile(`content/dump/tables/${name}.json`, Schema.Array(row)) : [];

const collecting = table(
  "CollectEventData",
  Schema.StructWithRest(
    Schema.Struct({
      code: Schema.Int,
      TitleLocale: Schema.Int,
      itemLocale: Schema.Int,
      eventDescLocale: Schema.Int,
      DescLocale1: Schema.Int,
      DescLocale2: Schema.Int,
    }),
    Others,
  ),
);
const list = table(
  "EventManagementData",
  Schema.StructWithRest(
    Schema.Struct({
      eventType: Schema.Int,
      eventCode: Schema.Int,
      eventNameLocale: Schema.Int,
    }),
    Others,
  ),
).filter(({ eventType }) => eventType === COLLECTING);

const Text = Schema.NullOr(Schema.String);
const texts = new Map(
  table("LocaleData", Schema.Struct({ code: Schema.Int, enUS: Text, koKR: Text })).map((row) => [
    row.code,
    row,
  ]),
);
const textOf = (code: number | undefined, language: "enUS" | "koKR"): string =>
  (texts.get(code ?? 0)?.[language] ?? "").replaceAll(/<\/?color[^>]*>/g, "").trim();

const NAMES = boxNames(ORIGINAL_CATALOG);

const KINDS: ReadonlyArray<readonly [RegExp, (amount: string, grade: string) => string]> = [
  [/^(.+) Diamonds$/, (amount) => `${amount} diamonds`],
  [/^(.+) RP$/, (amount) => `${amount} rhythm points`],
  [/^Card Pack (\d+)$/, (amount) => `a normal pack with ${amount} cards`],
  [/^Premium Pack (\d+)$/, (amount) => `a premium pack with ${amount} cards`],
  [
    /^Limited Theme Prism Pack (\d+)$/,
    (amount) =>
      `a prism pack with ${amount} ${amount === "1" ? "card" : "cards"} from limited themes`,
  ],
  [/^\w Grade Card \*(.+)$/, (amount, grade) => `${amount} ${grade} cards`],
  [
    /^Limited Theme Prism \w Grade Card \*(.+)$/,
    (amount, grade) => `${amount} ${grade} prism cards from limited themes`,
  ],
  [/^\d+% Power Up Card \*(.+)$/, (amount, percent) => `${amount} power-up cards (${percent})`],
];

/** Says what a line of the game's text promises in the words of describeBox. */
const inOurWords = (line: string): string => {
  for (const [pattern, write] of KINDS) {
    const amount = pattern.exec(line)?.[1]?.replace(" ~ ", " to ");
    const detail = /(\w) Grade|(\d+%)/.exec(line);
    if (amount !== undefined) return write(amount, detail?.[1] ?? detail?.[2] ?? "");
  }
  return line;
};

/** The lines with a chance at the end, such as "Card Pack 10 (18%)". */
const oddsIn = (text: string) =>
  [...text.matchAll(/^(.+?) \(([\d.]+)%\) *$/gm)].map(([, line = "", percent]) => ({
    text: inOurWords(line),
    percent: Number(percent),
  }));

describe.skipIf(!hasGameFiles)("The boxes of all collecting events", () => {
  it("have the contents and odds that the game's texts name", () => {
    for (const [column, box] of [
      ["DescLocale1", ORIGINAL_BOXES.normal],
      ["DescLocale2", ORIGINAL_BOXES.premium],
    ] as const) {
      const [code, ...others] = new Set(collecting.map((row) => row[column]));
      assert.deepStrictEqual(others, [], "all events share one text");
      const odds = oddsIn(textOf(code, "enUS"));
      assert.closeTo(
        odds.reduce((sum, { percent }) => sum + percent, 0),
        100,
        1e-9,
      );
      assert.deepStrictEqual(describeBox(box.contents, NAMES), odds);
      assert.deepStrictEqual(
        oddsIn(textOf(code, "koKR")).map(({ percent }) => percent),
        odds.map(({ percent }) => percent),
      );
    }
  });

  it("are paid with as many items as the game puts into a song", () => {
    const settings = new Map(
      table(
        "GameConfigData",
        Schema.Struct({ code: Schema.Int, integerValue: Schema.NullOr(Schema.Int) }),
      ).map(({ code, integerValue }) => [code, integerValue]),
    );
    assert.deepStrictEqual(
      [ITEMS_IN_SONG[0], ITEMS_IN_SONG[1], ITEMS_IN_SONG[2]],
      [settings.get(3001), settings.get(3002), settings.get(3003)],
    );
  });
});

const typeOf = (value: Schema.Json | undefined) =>
  value === null ? "empty" : Schema.is(Schema.String)(value) ? "text" : "number";

const CANDLES = 2;
const BIRTHDAY_CARDS = 10;
const FIRST = 0;
const LAST = 14;

layer(RetailApp)("The retail seed", (it) => {
  const readEvents = Effect.gen(function* () {
    const { db } = yield* Database;
    return yield* db.select().from(collectingEvents).orderBy(collectingEvents.code);
  });

  it.effect.skipIf(!hasGameFiles)("has all 15 collecting events, with their own numbers", () =>
    Effect.gen(function* () {
      const events = yield* readEvents;
      assert.strictEqual(events.length, 15);
      assert.deepStrictEqual(
        events.map((event) => ({
          code: event.code,
          openItemValue1: event.normalPrice,
          openItemValue2: event.premiumPrice,
          openItemValue3: event.premiumDiamonds,
          openItemCooltime2: event.premiumHours,
          openItemMaxcount: event.premiumPerDay,
        })),
        collecting.map((row) => ({
          code: row.code,
          openItemValue1: Number(row.openItemValue1),
          openItemValue2: Number(row.openItemValue2),
          openItemValue3: Number(row.openItemValue3),
          openItemCooltime2: Number(row.openItemCooltime2),
          openItemMaxcount: Number(row.openItemMaxcount),
        })),
      );
      // Only this one is faster, although its text says eight hours as well
      assert.strictEqual(events.find(({ code }) => code === BIRTHDAY_CARDS)?.premiumHours, 6);
      assert.deepStrictEqual(
        events.filter(({ banner }) => banner === null).map(({ code }) => code),
        [FIRST],
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)("leaves a place for the dates in the texts", () =>
    Effect.gen(function* () {
      for (const event of yield* readEvents) {
        const row = collecting.find(({ code }) => code === event.code);
        const listed = list.find(({ eventCode }) => eventCode === event.code);
        assert.strictEqual(event.item, textOf(row?.itemLocale, "enUS"));
        assert.strictEqual(event.koreanItem, textOf(row?.itemLocale, "koKR"));
        assert.strictEqual(event.name, textOf(listed?.eventNameLocale ?? row?.TitleLocale, "enUS"));
        for (const text of [
          event.description,
          event.koreanDescription,
          event.help,
          event.koreanHelp,
        ]) {
          // The last event did not name its dates
          assert.strictEqual(text?.includes(PERIOD), event.code !== LAST, `${event.code}: ${text}`);
          assert.notMatch(text ?? "", /KST|까지|<|>/);
        }
      }
      const candles = (yield* readEvents).find(({ code }) => code === CANDLES);
      const row = collecting.find(({ code }) => code === CANDLES);
      const period = describePeriod({ startsAt: "2022-12-15T14:00", endsAt: "2023-01-05T14:00" });
      assert.strictEqual(
        candles?.description.replace(PERIOD, period.english),
        textOf(row?.eventDescLocale, "enUS"),
      );
      assert.strictEqual(
        candles?.koreanDescription?.replace(PERIOD, period.korean),
        textOf(row?.eventDescLocale, "koKR"),
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)("has a file for every picture", () =>
    Effect.gen(function* () {
      const files = readFile("work/cdn/index.json", Schema.Record(Schema.String, Schema.String));
      const paths = (yield* readEvents).flatMap(({ itemPicture, background, banner }) => [
        itemPicture,
        background,
        ...(banner === null ? [] : [englishPath(banner), banner.replace(".png", "_koKR.png")]),
      ]);
      assert.strictEqual(paths.length, 15 * 4 - 2);
      assert.deepStrictEqual(
        paths.filter((path) => files[path]?.endsWith("blank.png") !== false),
        [],
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)(
    "can run again, in rows with the columns of the original ones",
    () =>
      Effect.gen(function* () {
        const events = (yield* readEvents).flatMap((row) => collectingEventOf(row) ?? []);
        const runs = events.map(({ code }, index) => ({
          id: index + 1,
          kind: "collecting" as const,
          event: code,
          startsAt: "2026-12-25T00:00",
          endsAt: "2027-01-05T14:00",
        }));
        const revision = {
          content: { ...ORIGINAL_CONTENT, events: runs },
          catalog: { ...ORIGINAL_CATALOG, events },
          publishedAt: 0,
        };
        const tools = {
          addressOf: (path: string) => path,
          texts: makeTextBook([]),
          looks: makeRewardLooks([], boxNames(revision.catalog)),
          passLooks: makePassLooks([], []),
        };
        const added = new Set(eventTexts(revision).map(({ code }) => code));
        for (const { table: name, edit } of eventEdits(revision, tools)) {
          if (name !== "emt" && name !== "cet") continue;
          const originals = name === "emt" ? list : collecting;
          const [example] = originals;
          const rows = edit([]);
          assert.deepStrictEqual(
            rows.map(({ code }) => code),
            runs.map(gameCodeOf),
          );
          for (const row of rows) {
            assert.deepStrictEqual(
              Object.keys(row).toSorted(),
              Object.keys(example ?? {}).toSorted(),
            );
            for (const [column, value] of Object.entries(row)) {
              const isText = /locale/i.test(column);
              if (isText)
                assert.isTrue(added.has(Number(value)) || texts.has(Number(value)), column);
              else assert.strictEqual(typeOf(value), typeOf(example?.[column]), column);
            }
          }
          if (name !== "cet") continue;
          // The original texts about the boxes fit all events but the one with another wait
          const own = rows.filter(
            ({ DescLocale1, DescLocale2 }) =>
              added.has(Number(DescLocale1)) || added.has(Number(DescLocale2)),
          );
          assert.deepStrictEqual(
            own.map(
              ({ code }) => events.find((_, index) => gameCodeOf({ id: index + 1 }) === code)?.code,
            ),
            [BIRTHDAY_CARDS],
          );
        }
      }),
  );
});
