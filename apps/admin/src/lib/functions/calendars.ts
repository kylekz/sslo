import { CalendarLibrary } from "@/lib/server/calendarLibrary.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Code, runChange, runFind } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { words } from "@/lib/server/words.server";
import { AttendanceCalendar, Comeback, WelcomeCalendar } from "@sslo/content/calendars";
import { PERIOD } from "@sslo/content/events";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

const Design = Schema.Struct({
  name: words(60),
  description: words(300, PERIOD),
  help: words(800, PERIOD),
  days: AttendanceCalendar.fields.days,
});

export const $fetchCalendar = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(CalendarLibrary, (library) => library.find(data.code))),
  );

export const $createCalendar = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Design))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(CalendarLibrary, (library) => library.create(context.admin, data))),
  );

export const $changeCalendar = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.Int, design: Design })))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(CalendarLibrary, (library) => library.change(context.admin, code, design)),
    ),
  );

export const $deleteCalendar = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(CalendarLibrary, (library) => library.remove(context.admin, data.code)),
    ),
  );

/** The gifts for new players and for returning ones, which are on without a run. */
export const $savePlayerGifts = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Union([
        Schema.Struct({ welcome: WelcomeCalendar }),
        Schema.Struct({ comeback: Comeback }),
      ]),
    ),
  )
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(ContentEditor, (editor) => editor.savePlayerGifts(context.admin, data)),
    ),
  );
