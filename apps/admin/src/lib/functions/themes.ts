import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

const Code = Schema.Struct({ code: Schema.Int.check(Schema.isInt32()) });

export const $fetchThemes = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(ThemeLibrary, (library) => library.list())));

export const $fetchTheme = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(async ({ data }) => {
    const theme = await run(Effect.flatMap(ThemeLibrary, (library) => library.find(data.code)));
    if (theme === undefined) throw notFound();
    return theme;
  });

export const $fetchFrames = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(ThemeLibrary, (library) => library.frames)));

/** Pictures can only be sent in a form, where every other value is a text. */
const Upload = Schema.instanceOf(File);
const NumberText = Schema.NumberFromString.check(Schema.isInt32());

const Look = Schema.Struct({
  // The game reads text between angle brackets as formatting
  name: Schema.Trimmed.check(
    Schema.isNonEmpty(),
    Schema.isMaxLength(30),
    Schema.isPattern(/^[^<>]*$/),
  ),
  frame: NumberText,
  smallName: Upload,
  largeName: Upload,
});

const bytesOf = async (file: File) => new Uint8Array(await file.arrayBuffer());

const lookOf = async ({ name, frame, smallName, largeName }: typeof Look.Type) => ({
  name,
  frame,
  smallName: await bytesOf(smallName),
  largeName: await bytesOf(largeName),
});

export const $createTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Look.fields, group: NumberText })),
    ),
  )
  .handler(async ({ data, context }) => {
    const look = await lookOf(data);
    return run(
      Effect.flatMap(ThemeLibrary, (library) => library.create(context.admin, data.group, look)),
    );
  });

export type ThemeResult = "saved" | "is_final" | "is_scheduled" | "unusable_picture";

export const $changeTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Look.fields, code: NumberText })),
    ),
  )
  .handler(async ({ data, context }) => {
    const look = await lookOf(data);
    return run(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.changeLook(context.admin, data.code, look),
      ).pipe(
        Effect.as<ThemeResult>("saved"),
        Effect.catchTag("ThemeIsFinal", () => Effect.succeed<ThemeResult>("is_final")),
      ),
    );
  });

export const $putCard = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          theme: NumberText,
          member: NumberText,
          kind: Schema.Literals(["normal", "prism"]),
          small: Upload,
          large: Upload,
        }),
      ),
    ),
  )
  .handler(async ({ data }) => {
    const { theme, member, kind } = data;
    const [small, large] = await Promise.all([bytesOf(data.small), bytesOf(data.large)]);
    return run(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.putCard({ theme, member, isPrism: kind === "prism", small, large }),
      ).pipe(
        Effect.as<ThemeResult>("saved"),
        Effect.catchTags({
          ThemeIsFinal: () => Effect.succeed<ThemeResult>("is_final"),
          UnusablePicture: () => Effect.succeed<ThemeResult>("unusable_picture"),
        }),
      ),
    );
  });

export const $putShopPictures = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({ release: NumberText, ten: Upload, one: Upload, backdrop: Upload }),
      ),
    ),
  )
  .handler(async ({ data }) => {
    const [ten, one, backdrop] = await Promise.all([
      bytesOf(data.ten),
      bytesOf(data.one),
      bytesOf(data.backdrop),
    ]);
    await run(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.putShopPictures(data.release, { ten, one, backdrop }),
      ),
    );
  });

export const $removeCards = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ theme: Schema.Int, member: Schema.Int })))
  .handler(({ data }) =>
    run(
      Effect.flatMap(ThemeLibrary, (library) => library.removeCards(data.theme, data.member)).pipe(
        Effect.as<ThemeResult>("saved"),
        Effect.catchTag("ThemeIsFinal", () => Effect.succeed<ThemeResult>("is_final")),
      ),
    ),
  );

export const $deleteTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    run(
      Effect.flatMap(ThemeLibrary, (library) => library.remove(context.admin, data.code)).pipe(
        Effect.as<ThemeResult>("saved"),
        Effect.catchTags({
          ThemeIsFinal: () => Effect.succeed<ThemeResult>("is_final"),
          ThemeIsScheduled: () => Effect.succeed<ThemeResult>("is_scheduled"),
        }),
      ),
    ),
  );
