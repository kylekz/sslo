import { Schema } from "effect";

/** Lists arrive as JSON inside a string. Every list the game sends holds different IDs or codes. */
export const IntList = (limit: number) =>
  Schema.fromJsonString(
    Schema.Array(Schema.Int).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(limit),
      Schema.isUnique(),
    ),
  );
