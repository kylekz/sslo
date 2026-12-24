import {
  CardFiles,
  Code,
  Name,
  NumberText,
  runChange,
  runFind,
  Upload,
} from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchThemes = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(ThemeLibrary, (library) => library.list())));

export const $fetchTheme = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(ThemeLibrary, (library) => library.find(data.code))),
  );

const Look = Schema.Struct({
  name: Name,
  group: NumberText,
  edges: NumberText,
  smallName: Upload,
  largeName: Upload,
});

export const $createTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          ...Look.fields,
          kind: Schema.Literals(["regular", "limited"]),
        }),
      ),
    ),
  )
  .handler(({ data: { kind, ...look }, context }) =>
    run(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.create(context.admin, kind === "limited", look),
      ),
    ),
  );

export const $changeTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Look.fields, code: NumberText })),
    ),
  )
  .handler(({ data: { code, ...look }, context }) =>
    runChange(Effect.flatMap(ThemeLibrary, (library) => library.change(context.admin, code, look))),
  );

export const $putLettering = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          smallName: Schema.optionalKey(Upload),
          largeName: Schema.optionalKey(Upload),
        }),
      ),
    ),
  )
  .handler(({ data: { code, ...lettering }, context }) =>
    runChange(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.putLettering(context.admin, code, lettering),
      ),
    ),
  );

export const $releaseTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.Struct({ ...Code.fields, isReleased: Schema.Boolean })),
  )
  .handler(({ data: { code, isReleased }, context }) =>
    runChange(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.setReleased(context.admin, code, isReleased),
      ),
    ),
  );

/** The normal pictures are left out when only the prism card changes. */
export const $putCard = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          theme: NumberText,
          member: NumberText,
          normal: Schema.optionalKey(CardFiles),
          prism: CardFiles,
        }),
      ),
    ),
  )
  .handler(({ data }) =>
    runChange(Effect.flatMap(ThemeLibrary, (library) => library.putCard(data))),
  );

export const $putShopPictures = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({ release: NumberText, ten: Upload, one: Upload, backdrop: Upload }),
      ),
    ),
  )
  .handler(({ data: { release, ...pictures } }) =>
    run(Effect.flatMap(ThemeLibrary, (library) => library.putShopPictures(release, pictures))),
  );

export const $undoCards = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ theme: Schema.Int, member: Schema.Int })))
  .handler(({ data }) =>
    runChange(
      Effect.flatMap(ThemeLibrary, (library) => library.undoCards(data.theme, data.member)),
    ),
  );

export const $deleteTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(ThemeLibrary, (library) => library.remove(context.admin, data.code))),
  );
