import { bytesOf, Code, Name, NumberText, runChange, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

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

const Look = Schema.Struct({
  name: Name,
  group: NumberText,
  edges: NumberText,
  smallName: Upload,
  largeName: Upload,
});

const lookOf = async ({ name, group, edges, smallName, largeName }: typeof Look.Type) => ({
  name,
  group,
  edges,
  smallName: await bytesOf(smallName),
  largeName: await bytesOf(largeName),
});

/** The form has fields such as normal[small] for them. */
const CardFiles = Schema.Struct({ small: Upload, large: Upload });

const cardOf = async ({ small, large }: typeof CardFiles.Type) => ({
  small: await bytesOf(small),
  large: await bytesOf(large),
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
  .handler(async ({ data, context }) => {
    const look = await lookOf(data);
    return run(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.create(context.admin, data.kind === "limited", look),
      ),
    );
  });

export const $changeTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Look.fields, code: NumberText })),
    ),
  )
  .handler(async ({ data, context }) => {
    const look = await lookOf(data);
    return runChange(
      Effect.flatMap(ThemeLibrary, (library) => library.change(context.admin, data.code, look)),
    );
  });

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
  .handler(async ({ data: { code, smallName, largeName }, context }) => {
    const lettering = {
      smallName: smallName && (await bytesOf(smallName)),
      largeName: largeName && (await bytesOf(largeName)),
    };
    return runChange(
      Effect.flatMap(ThemeLibrary, (library) =>
        library.putLettering(context.admin, code, lettering),
      ),
    );
  });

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
  .handler(async ({ data: { theme, member, normal, prism } }) => {
    const upload = {
      theme,
      member,
      normal: normal && (await cardOf(normal)),
      prism: await cardOf(prism),
    };
    return runChange(Effect.flatMap(ThemeLibrary, (library) => library.putCard(upload)));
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
