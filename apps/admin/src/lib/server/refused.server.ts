import { Schema } from "effect";

export const REASONS = [
  "already_scheduled",
  "calendar_clashes",
  "cannot_be_sold",
  "draft_changed",
  "group_is_used",
  "group_size",
  "artist_is_used",
  "edges_are_used",
  "event_clashes",
  "event_is_on",
  "event_is_used",
  "is_live",
  "is_scheduled",
  "no_banner",
  "no_cards",
  "not_on_schedule",
  "other_song",
  "owned_cards",
  "schedule_not_ready",
  "solo_group",
  "stays_free",
  "unknown_prize",
  "unusable_audio",
  "unusable_chart",
  "unusable_clip",
  "unusable_picture",
  "was_on_sale",
] as const;
export type Reason = (typeof REASONS)[number];

/** A change that would break the game or something players already have, or that comes too late. */
export class Refused extends Schema.TaggedError<Refused>()("Refused", {
  reason: Schema.Literals(REASONS),
}) {}
