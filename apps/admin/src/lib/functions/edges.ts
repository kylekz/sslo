import { EdgeLibrary } from "@/lib/server/edgeLibrary.server";
import { bytesOf, Code, Name, NumberText, runChange, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchEdges = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(EdgeLibrary, (library) => library.list())));

const EdgeUpload = Schema.Struct({ Large: Upload, Small: Upload, Collection: Upload });

const edgeOf = async ({ Large, Small, Collection }: typeof EdgeUpload.Type) => ({
  Large: await bytesOf(Large),
  Small: await bytesOf(Small),
  Collection: await bytesOf(Collection),
});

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
  .handler(async ({ data, context }) => {
    const [C, B, A, S, R] = await Promise.all([
      edgeOf(data.C),
      edgeOf(data.B),
      edgeOf(data.A),
      edgeOf(data.S),
      edgeOf(data.R),
    ]);
    return runChange(
      Effect.flatMap(EdgeLibrary, (library) =>
        library.create(context.admin, data.name, { C, B, A, S, R }),
      ),
    );
  });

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
  .handler(async ({ data, context }) => {
    const edge = await edgeOf(data);
    return runChange(
      Effect.flatMap(EdgeLibrary, (library) =>
        library.putGrade(context.admin, data.code, data.grade, edge),
      ),
    );
  });

export const $deleteEdges = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(EdgeLibrary, (library) => library.remove(context.admin, data.code))),
  );
