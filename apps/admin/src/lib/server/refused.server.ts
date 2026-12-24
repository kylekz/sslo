import { Schema } from "effect";

export const REASONS = [
  "group_is_used",
  "group_size",
  "artist_is_used",
  "edges_are_used",
  "is_live",
  "is_scheduled",
  "no_cards",
  "other_song",
  "owned_cards",
  "solo_group",
  "unusable_audio",
  "unusable_chart",
  "unusable_picture",
] as const;
export type Reason = (typeof REASONS)[number];

/** A change that would break the game, or something players already have. */
export class Refused extends Schema.TaggedError<Refused>()("Refused", {
  reason: Schema.Literals(REASONS),
}) {}
