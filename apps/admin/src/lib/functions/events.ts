import { CalendarLibrary } from "@/lib/server/calendarLibrary.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { EventLibrary } from "@/lib/server/eventLibrary.server";
import { Code, gameText, NumberText, runChange, runFind, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { MissionEventLibrary } from "@/lib/server/missionEventLibrary.server";
import { run } from "@/lib/server/runtime.server";
import { StarPassLibrary } from "@/lib/server/starPassLibrary.server";
import { PicturePath } from "@/lib/server/words.server";
import { EVENT_KINDS, NormalBox, PremiumBox } from "@sslo/content/events";
import { KoreanMinute } from "@sslo/content/koreanDays";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

/** All kinds, with the newest of each first. */
export const $fetchEvents = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() =>
    run(
      Effect.gen(function* () {
        const passes = yield* (yield* StarPassLibrary).list();
        const missions = yield* (yield* MissionEventLibrary).list();
        const collecting = yield* (yield* EventLibrary).list();
        const calendars = yield* (yield* CalendarLibrary).list();
        return [...calendars, ...passes, ...missions, ...collecting];
      }),
    ),
  );

export const $fetchEvent = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(EventLibrary, (library) => library.find(data.code))),
  );

const text = (maximum: number) =>
  Schema.Struct({
    english: gameText(maximum).check(Schema.isNonEmpty()),
    korean: Schema.NullOr(gameText(maximum).check(Schema.isNonEmpty())),
  });

/** One field of the form, because the boxes have lists inside. */
const Design = Schema.fromJsonString(
  Schema.Struct({
    name: text(60),
    item: text(40),
    description: text(500),
    help: text(500),
    normalBox: NormalBox,
    premiumBox: PremiumBox,
  }),
);

export const $createEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({ design: Design, itemPicture: Upload, background: Upload, banner: Upload }),
      ),
    ),
  )
  .handler(({ data: { design, ...pictures }, context }) =>
    run(Effect.flatMap(EventLibrary, (library) => library.create(context.admin, design, pictures))),
  );

export const $changeEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          design: Design,
          itemPicture: Schema.optionalKey(Upload),
          background: Schema.optionalKey(Upload),
          banner: Schema.optionalKey(Upload),
        }),
      ),
    ),
  )
  .handler(({ data: { code, design, ...pictures }, context }) =>
    runChange(
      Effect.flatMap(EventLibrary, (library) =>
        library.change(context.admin, code, design, pictures),
      ),
    ),
  );

export const $deleteEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(EventLibrary, (library) => library.remove(context.admin, data.code))),
  );

const Times = Schema.Struct({ startsAt: KoreanMinute, endsAt: KoreanMinute }).check(
  Schema.makeFilter(({ startsAt, endsAt }) => startsAt < endsAt),
);

/** Puts an event on the schedule, with a banner in the lobby if there is a picture for one. */
export const $addEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        kind: Schema.Literals(EVENT_KINDS),
        event: Schema.Int,
        times: Times,
        banner: Schema.NullOr(
          Schema.Struct({
            name: gameText(60).check(Schema.isNonEmpty()),
            picture: PicturePath,
            eventPicture: PicturePath,
          }),
        ),
      }),
    ),
  )
  .handler(({ data: { kind, event, times, banner }, context }) =>
    runChange(
      Effect.flatMap(ContentEditor, (editor) =>
        editor.addEvent(context.admin, { kind, event, ...times }, banner),
      ),
    ),
  );

export const $moveEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.Int, times: Times })))
  .handler(({ data: { id, times }, context }) =>
    runChange(
      Effect.flatMap(ContentEditor, (editor) => editor.moveEvent(context.admin, id, times)),
    ),
  );

export const $removeEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.Int })))
  .handler(({ data, context }) =>
    run(Effect.flatMap(ContentEditor, (editor) => editor.removeEvent(context.admin, data.id))),
  );
