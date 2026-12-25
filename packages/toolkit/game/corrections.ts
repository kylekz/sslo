/** What we change in the original tables, so that the game works with our server. docs/patches.md explains each. */
import type { Row, ShortName } from "./tables.ts";

type Correction = (rows: ReadonlyArray<Row>) => ReadonlyArray<Row>;
type Columns = Omit<Row, "code">;

const THEME_EXCHANGER = 0;
const DIAMOND_ICON = 608;
/** Rows of the config table that show the Google, Facebook and Apple sign-in buttons. We do not support them. */
const SOCIAL_LOGIN = [50, 51, 52];
const SONG_OF_THE_DAY = 2;
/** "Clear {1} by {0} (any difficulty)" */
const CLEAR_THIS_SONG = 70_004_107;
const FAR_FUTURE = 4_102_444_800_000;
const LAST_YEAR = 2024;
const EXTENDED_TO = 2030;

/** Records pay rewards here from this month on, and the first season of world records is the quarter that it is in. */
const FIRST_RECORD_MONTH = { year: 2026, month: 12 };
const MONTHS = 12;
const QUARTER = 3;
const KOREAN_OFFSET = 9 * 60 * 60 * 1000;

const MISSING_TEXTS = [
  // The popup for a mission that ended while the list was open: its message and its button
  { code: 200_200_001, text: "This mission has ended. The list will be updated." },
  { code: 200_200_002, text: "OK" },
  // The button in the settings that turns a member back into a guest
  { code: 114_004_403, text: "Disconnect" },
];

/** Choices between cards whose own pictures nobody has any more. The one of the usual card selector looks alike. */
const SELECTOR_PICTURES = Object.entries({
  R: [30_001, 30_053, 30_055, 30_063, 30_072],
  S: [30_062],
  B: [30_060],
}).flatMap(([grade, codes]) => {
  const file = `resources/images/icon/353x232/cardselector_${grade}.png?v=22083001`;
  return codes.map((code): [number, Columns] => [
    code,
    { productImage: `http://d3exy8s96shf22.cloudfront.net/${file}` },
  ]);
});

const correct =
  (corrections: ReadonlyMap<number, Columns>): Correction =>
  (rows) =>
    rows.map((row) => ({ ...row, ...corrections.get(row.code) }));

/** Hides shop products by moving their start of sale. Login still needs the rows, so they cannot be left out. */
const withdraw =
  (kept: ReadonlyArray<number> = []): Correction =>
  (rows) =>
    rows.map((row) =>
      kept.includes(row.code) ? row : { ...row, sellStartAt: FAR_FUTURE, sellEndAt: null },
    );

/** The attendance tables stop at the end of 2024, and the lobby crashes on later days. Repeats their last year. */
const extendCalendar =
  (column: string): Correction =>
  (rows) => {
    const lastYear = rows.filter((row) => row[column] === LAST_YEAR);
    const next = Math.max(...rows.map(({ code }) => code)) + 1;
    const years = Array.from(
      { length: EXTENDED_TO - LAST_YEAR },
      (_, index) => LAST_YEAR + 1 + index,
    );
    const copies = years.flatMap((year) => lastYear.map((row) => ({ ...row, [column]: year })));
    return [...rows, ...copies.map((row, index) => ({ ...row, code: next + index }))];
  };

/** Midnight in Korea on the first day of a month, which is counted from January of the year 0. */
const startOfMonth = (month: number): number =>
  Date.UTC(Math.floor(month / MONTHS), month % MONTHS) - KOREAN_OFFSET;

/** The tables for records stop in the spring of 2024. Repeats their last month, or their last season, for later ones. */
const extendRecords =
  (months: number, change: (row: Row, index: number) => Columns = () => ({})): Correction =>
  (rows) => {
    const lastStart = Math.max(...rows.map(({ startAt }) => Number(startAt)));
    const last = rows.filter(({ startAt }) => startAt === lastStart);
    const next = Math.max(...rows.map(({ code }) => code)) + 1;
    const { year, month } = FIRST_RECORD_MONTH;
    const first = Math.floor((year * MONTHS + month - 1) / months);
    const copies = Array.from(
      { length: ((EXTENDED_TO + 1) * MONTHS) / months - first },
      (_, index) => {
        const start = (first + index) * months;
        // The last moment still belongs to it, for the game too
        const dates = { startAt: startOfMonth(start), endAt: startOfMonth(start + months) - 1 };
        return last.map((row) => ({ ...row, ...dates, ...change(row, index) }));
      },
    ).flat();
    return [...rows, ...copies.map((row, index) => ({ ...row, code: next + index }))];
  };

const addTexts: Correction = (rows) => {
  const languages = Object.keys(rows[0] ?? {}).filter((column) => column !== "code");
  return [
    ...rows,
    ...MISSING_TEXTS.map(({ code, text }) => ({
      code,
      ...Object.fromEntries(languages.map((language) => [language, text])),
    })),
  ];
};

export const CORRECTIONS: ReadonlyArray<{
  readonly table: ShortName;
  readonly correction: Correction;
}> = [
  {
    table: "gcd",
    correction: correct(new Map(SOCIAL_LOGIN.map((code) => [code, { booleanValue: false }]))),
  },
  { table: "add", correction: extendCalendar("years") },
  { table: "acd", correction: extendCalendar("year") },
  { table: "mrc", correction: extendRecords(1) },
  {
    table: "wrc",
    correction: extendRecords(QUARTER, ({ seasonCode }, index) => ({
      seasonCode: Number(seasonCode) + 1 + index,
    })),
  },
  // The shop hangs when it is opened on a locked tab, which the + next to diamonds and coins does
  {
    table: "smp",
    correction: correct(
      new Map([
        [3000, { unLock: true }],
        [4000, { unLock: true }],
        [10_000, { unLock: false }],
      ]),
    ),
  },
  // This costs diamonds, but shows the icon of a currency that is not used
  {
    table: "dcs",
    correction: correct(new Map([[THEME_EXCHANGER, { paymentIcon1: DIAMOND_ICON }]])),
  },
  // The fan build changed the conditions of the daily missions, which gives them the wrong text and link
  {
    table: "mss",
    correction: correct(
      new Map(
        [108, 106, 107, 102, 103, 105].map((conditionCode, code) => [code, { conditionCode }]),
      ),
    ),
  },
  // It also took the name of the song out of this one
  {
    table: "mss",
    correction: correct(new Map([[SONG_OF_THE_DAY, { descLocale: CLEAR_THIS_SONG }]])),
  },
  { table: "smesc", correction: correct(new Map(SELECTOR_PICTURES)) },
  // Diamonds were only sold for real money, and our server cannot deliver the other special items
  { table: "dis", correction: withdraw() },
  { table: "dcs", correction: withdraw([THEME_EXCHANGER]) },
  { table: "lcd", correction: addTexts },
];
