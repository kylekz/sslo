import { GRADE_LETTERS } from "@sslo/content/catalog";
import { Schema } from "effect";

/** What the page needs to know before it can draw. All pictures are addresses on the script's own server. */
export const Setup = Schema.Struct({
  edges: Schema.Array(
    Schema.Struct({
      code: Schema.Int,
      pictures: Schema.Array(
        Schema.Struct({ grade: Schema.Literals(GRADE_LETTERS), picture: Schema.String }),
      ),
    }),
  ),
  photos: Schema.Array(Schema.Struct({ name: Schema.String, picture: Schema.String })),
});
