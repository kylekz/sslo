import { Schema } from "effect";

/** A text in the two languages that the events of the original game had. All others show the English one. */
export const EventText = Schema.Struct({
  english: Schema.String,
  /** Null where nobody has translated it. */
  korean: Schema.NullOr(Schema.String),
});
export type EventText = typeof EventText.Type;
