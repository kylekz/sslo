import { Schema } from "effect";

/** The seeds and the database or the files do not fit together. The message says what to do about it. */
export class SeedError extends Schema.TaggedError<SeedError>()("SeedError", {
  message: Schema.String,
}) {}
