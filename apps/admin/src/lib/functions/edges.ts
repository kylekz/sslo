import { EdgeLibrary } from "@/lib/server/edgeLibrary.server";
import { Code, Name, NumberText, runChange, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchEdges = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(EdgeLibrary, (library) => library.list())));

const EdgeUpload = Schema.Struct({ Large: Upload, Small: Upload, Collection: Upload });

/** The form has fields such as C[Large] for each grade and size. */
export const $createEdges = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          name: Name,
          C: EdgeUpload,
          B: EdgeUpload,
          A: EdgeUpload,
          S: EdgeUpload,
          R: EdgeUpload,
        }),
      ),
    ),
  )
  .handler(({ data: { name, ...grades }, context }) =>
    runChange(
      Effect.flatMap(EdgeLibrary, (library) => library.create(context.admin, name, grades)),
    ),
  );

export const $putEdge = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          grade: Schema.Literals(GRADE_LETTERS),
          ...EdgeUpload.fields,
        }),
      ),
    ),
  )
  .handler(({ data: { code, grade, ...edge }, context }) =>
    runChange(
      Effect.flatMap(EdgeLibrary, (library) => library.putGrade(context.admin, code, grade, edge)),
    ),
  );

export const $deleteEdges = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(EdgeLibrary, (library) => library.remove(context.admin, data.code))),
  );
