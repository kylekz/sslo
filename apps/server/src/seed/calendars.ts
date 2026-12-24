import { AttendanceCalendar } from "@sslo/content/calendars";
import { PERIOD } from "@sslo/content/events";
import { Database } from "@sslo/database/Database";
import { attendanceCalendars, calendarDays, news } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { CALENDAR_TYPE } from "../content/calendarTables.ts";
import { prizeByIcon } from "../economy/originalPrizes.ts";
import type { ContentKind } from "./kinds.ts";
import { TextRow } from "./missionEvents.ts";

const CalendarRow = Schema.Struct({
  code: Schema.Int,
  attendanceType: Schema.Int,
  /** The number that its days have. Play time has none. */
  attendanceGroup: Schema.NullOr(Schema.Int),
  attendanceTitleLocale: Schema.Int,
  attendanceDescripLocale: Schema.Int,
  description: Schema.Int,
});

/** A day of a calendar. It has room for five rewards, but the original ones only had one each. */
export const DayRow = Schema.Struct({
  code: Schema.Int,
  attendanceGroup: Schema.Int,
  days: Schema.Int,
  rewardIcon1: Schema.Int,
  rewardQuantity1: Schema.Int,
  rewardIcon2: Schema.Null,
});

/** Such as "Oct 14 (Fri) ~ Oct 27 (Thu) KST", with "for 2 weeks" on either side, and the same in Korean. */
const PERIODS =
  /(?:For 2 weeks, )?[A-Z][a-z]{2} \d+ \([A-Z][a-z]{2}\) ~ [A-Z][a-z]{2} \d+ \([A-Z][a-z]{2}\)(?:, for 2 weeks \(KST\)| KST)|\d+\. \d+\. \(.\) ~ \d+\. \d+\. \(.\) ?까지(?: 2주간)?/g;

/**
 * Lines that are not true here: how long the calendar runs, which the schedule decides, and that only those days count on
 * which players look into it.
 */
const OUTDATED =
  /active for 14 days|only for 2 weeks|14일 동안만|2주 동안만|enter this attendance page|출석부 페이지에/;

const clean = (text: string): string =>
  text
    .replace(PERIODS, PERIOD)
    .split(/\n(?=※)/)
    .filter((line) => !OUTDATED.test(line))
    .join("\n")
    .trim();

/** The calendars of the original game's events, without their dates. Those for new players are not in a table. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const tables = yield* Effect.all({
    calendars: readTable("amt", CalendarRow),
    days: readTable("eat", DayRow),
    texts: readTable("lcd", TextRow),
  });
  const texts = new Map(tables.texts.map((text) => [text.code, text]));
  const textOf = (code: number) => {
    const { enUS, koKR } = texts.get(code) ?? {};
    return { english: clean(enUS ?? "Unknown"), korean: koKR == null ? null : clean(koKR) };
  };
  const calendars = tables.calendars.filter(
    ({ attendanceType }) => attendanceType === CALENDAR_TYPE.event,
  );
  for (const calendar of calendars) {
    const name = textOf(calendar.attendanceTitleLocale);
    const description = textOf(calendar.attendanceDescripLocale);
    const help = textOf(calendar.description);
    const days = yield* Schema.decodeUnknownEffect(AttendanceCalendar.fields.days)(
      tables.days
        .filter(({ attendanceGroup }) => attendanceGroup === calendar.attendanceGroup)
        .toSorted((one, other) => one.days - other.days)
        .map(({ rewardIcon1, rewardQuantity1 }) => [prizeByIcon(rewardIcon1, rewardQuantity1)]),
    );
    yield* db.insert(attendanceCalendars).values({
      code: calendar.code,
      name: name.english,
      koreanName: name.korean,
      description: description.english,
      koreanDescription: description.korean,
      help: help.english,
      koreanHelp: help.korean,
    });
    yield* db
      .insert(calendarDays)
      .values(days.map((gifts, index) => ({ calendarCode: calendar.code, day: index + 1, gifts })));
  }
});

/** The news of the original game came from its server, so nobody has them any more. */
export const calendars = {
  name: "attendance calendars and news",
  tables: [attendanceCalendars, calendarDays, news],
  addOriginals,
} satisfies ContentKind;
