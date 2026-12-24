import { Code, gameText, runChange } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { NewsLibrary } from "@/lib/server/newsLibrary.server";
import { run } from "@/lib/server/runtime.server";
import { PicturePath } from "@/lib/server/words.server";
import { NewsBanner } from "@sslo/content/news";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

const { language, link, times } = NewsBanner.fields;
const Design = Schema.Struct({
  name: gameText(60).check(Schema.isNonEmpty()),
  picture: PicturePath,
  eventPicture: Schema.NullOr(PicturePath),
  language,
  link,
  times,
}).check(
  Schema.makeFilter((design) => design.times.kind === "dates" || design.link.kind === "event"),
);

export const $fetchNews = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(NewsLibrary, (library) => library.list())));

/** Without a number for a new banner. */
export const $saveNews = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.NullOr(Schema.Int), design: Design })),
  )
  .handler(({ data: { code, design }, context }) =>
    runChange(Effect.flatMap(NewsLibrary, (library) => library.save(context.admin, code, design))),
  );

export const $moveNews = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.Int, by: Schema.Literals([-1, 1]) })),
  )
  .handler(({ data: { code, by }, context }) =>
    run(Effect.flatMap(NewsLibrary, (library) => library.move(context.admin, code, by))),
  );

export const $deleteNews = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(NewsLibrary, (library) => library.remove(context.admin, data.code))),
  );
