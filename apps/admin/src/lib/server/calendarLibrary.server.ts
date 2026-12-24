import type { Admin } from "@sslo/auth/AdminSessions";
import type { AttendanceCalendar } from "@sslo/content/calendars";
import { FIRST_NEW_EVENT, isRunOf } from "@sslo/content/events";
import { calendarsOf } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { attendanceCalendars, calendarDays } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Refused } from "./refused.server";

/** Everything an admin decides about a calendar. */
export type CalendarDesign = Omit<AttendanceCalendar, "kind" | "code">;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const log = yield* ActivityLog;

  const read = Effect.fnUntraced(function* (code: number | undefined) {
    const calendars = yield* db
      .select()
      .from(attendanceCalendars)
      .where(code === undefined ? undefined : eq(attendanceCalendars.code, code))
      .orderBy(asc(attendanceCalendars.code));
    const days = yield* db
      .select()
      .from(calendarDays)
      .where(code === undefined ? undefined : eq(calendarDays.calendarCode, code))
      .orderBy(asc(calendarDays.day));
    return calendarsOf({ calendars, days });
  }, Effect.orDie);

  const canDelete = Effect.fnUntraced(function* (code: number) {
    if (code < FIRST_NEW_EVENT) return false;
    // It can also be in the live game until its removal is published
    const { content: live } = yield* draft.live;
    const { content } = yield* draft.current;
    return ![...content.events, ...live.events].some((run) =>
      isRunOf(run, { kind: "calendar", code }),
    );
  });

  const list = Effect.fn("CalendarLibrary.list")(function* () {
    return (yield* read(undefined))
      .map(({ kind, code, name, days }) => ({
        kind,
        code,
        name: name.english,
        isOriginal: code < FIRST_NEW_EVENT,
        days: days.length,
      }))
      .toReversed();
  });

  const find = Effect.fn("CalendarLibrary.find")(function* (code: number) {
    const [calendar] = yield* read(code);
    return calendar && { ...calendar, canDelete: yield* canDelete(code) };
  });

  const columnsOf = ({ name, description, help }: CalendarDesign) => ({
    name: name.english,
    koreanName: name.korean,
    description: description.english,
    koreanDescription: description.korean,
    help: help.english,
    koreanHelp: help.korean,
  });

  const saveDays = Effect.fnUntraced(function* (calendarCode: number, { days }: CalendarDesign) {
    yield* db.delete(calendarDays).where(eq(calendarDays.calendarCode, calendarCode));
    yield* db
      .insert(calendarDays)
      .values(days.map((gifts, index) => ({ calendarCode, day: index + 1, gifts })));
  }, Effect.orDie);

  const create = Effect.fn("CalendarLibrary.create")((admin: Admin, design: CalendarDesign) =>
    draft.change(
      Effect.gen(function* () {
        const code = yield* draft.nextCode(
          attendanceCalendars,
          attendanceCalendars.code,
          FIRST_NEW_EVENT,
        );
        yield* db
          .insert(attendanceCalendars)
          .values({ code, ...columnsOf(design) })
          .pipe(Effect.orDie);
        yield* saveDays(code, design);
        yield* log.recordChange(admin, "event", "created", design.name.english);
        return code;
      }),
    ),
  );

  const change = Effect.fn("CalendarLibrary.change")(
    (admin: Admin, code: number, design: CalendarDesign) =>
      draft.change(
        Effect.gen(function* () {
          yield* db
            .update(attendanceCalendars)
            .set(columnsOf(design))
            .where(eq(attendanceCalendars.code, code))
            .pipe(Effect.orDie);
          yield* saveDays(code, design);
          yield* log.recordChange(admin, "event", "changed", design.name.english);
        }),
      ),
  );

  const remove = Effect.fn("CalendarLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        if (!(yield* canDelete(code))) return yield* new Refused({ reason: "event_is_used" });
        const [removed] = yield* db
          .delete(attendanceCalendars)
          .where(eq(attendanceCalendars.code, code))
          .returning({ name: attendanceCalendars.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, "event", "deleted", removed.name);
      }),
    ),
  );

  return { list, find, create, change, remove };
});

/** The attendance calendars of events, with the gifts of each day. */
export class CalendarLibrary extends Context.Service<
  CalendarLibrary,
  Effect.Success<typeof make>
>()("@sslo/admin/CalendarLibrary") {
  static readonly layer = Layer.effect(CalendarLibrary, make);
}
