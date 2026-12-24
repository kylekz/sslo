import type { ChangeResult } from "@/lib/server/forms.server";
import type { Reason } from "@/lib/server/refused.server";
import { toast } from "sonner";

const REASONS = {
  artist_is_used: "This artist is still in a group.",
  edges_are_used: "A theme still uses these card edges.",
  group_is_used: "This group still has themes. Delete those first.",
  group_size: "A group has 3 to 12 members.",
  is_live: "Players already have this, so it has to stay.",
  is_scheduled: "Take the theme off the schedule first.",
  no_cards: "Add at least one card first.",
  other_song: "These files are not from the same song. Their lengths do not match.",
  owned_cards:
    "Players own cards here of someone who is not in that group and has no other regular card. Give them one first.",
  solo_group: "Themes cannot move to or from a solo artist.",
  unusable_audio: "The game cannot play this audio. It needs the .ogg files that make.ts wrote.",
  unusable_chart: "The game cannot play one of these beatmaps. Each level needs its own file.",
  unusable_picture: "The game cannot show this picture. Try another one.",
} satisfies Record<Reason, string>;

/** Tells the admin why a change was refused, or that it was saved. Without a text, only refusals show up. */
export const report = (result: ChangeResult, success?: string): boolean => {
  if (result !== "saved") toast.error(REASONS[result]);
  else if (success !== undefined) toast.success(success);
  return result === "saved";
};
