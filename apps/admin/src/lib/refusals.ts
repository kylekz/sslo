import type { ChangeResult } from "@/lib/server/forms.server";
import type { Reason } from "@/lib/server/refused.server";
import { GROUP_SIZE } from "@sslo/content/catalog";
import { toast } from "sonner";

/** Why a change was refused, in words. */
export const REFUSALS = {
  already_scheduled: "This theme is already on during some of these days.",
  artist_is_used: "This artist is still in a group, or has an artist pack.",
  calendar_clashes:
    "Another calendar is on during some of this time. The game cannot open several of them.",
  cannot_be_sold: "This theme has no cards yet, or is not a limited one.",
  draft_changed: "Someone changed the draft just now. Check it again.",
  edges_are_used: "A theme still uses these card edges.",
  event_clashes:
    "Another collecting event is on during some of this time. The game only finds one.",
  event_is_on: "This event is already on during some of this time.",
  event_is_used: "This event is on the schedule, or in the live game.",
  group_is_used:
    "This group still has themes, songs, wallpapers or profile pictures. Delete those first.",
  group_size: `A group has ${GROUP_SIZE.smallest} to ${GROUP_SIZE.largest} members.`,
  is_live: "Players already have this, so it has to stay.",
  is_scheduled: "Take the theme off the schedule first.",
  no_banner: "Add a banner for the list of events first.",
  no_cards: "Add at least one card first.",
  not_on_schedule: "Someone took this off the schedule in the meantime.",
  other_song: "These files are not from the same song. Their lengths do not match.",
  owned_cards:
    "Players own cards here of someone who is not in that group and has no other regular card. Give them one first.",
  schedule_not_ready:
    "Players could not get the cards of a theme on the schedule. Nothing was published.",
  solo_group: "Themes cannot move to or from a solo artist.",
  stays_free: "Everyone has this wallpaper already, so it has to stay free.",
  unknown_prize: "One of these gifts is not in the game yet. Publish it first.",
  unusable_audio:
    "The game cannot play this audio. It needs the .ogg files that `sslo song make` wrote.",
  unusable_chart: "The game cannot play one of these beatmaps. Each level needs its own file.",
  unusable_clip:
    "The game cannot play this. It needs Ogg Vorbis in stereo with 44.1 kHz, 15 seconds at most.",
  unusable_picture: "The game cannot show this picture. Try another one.",
  was_on_sale: "This was in the shop already. Let it end instead.",
} satisfies Record<Reason, string>;

/** Tells the admin why a change was refused, or that it was saved. Without a text, only refusals show up. */
export const report = (result: ChangeResult, success?: string): boolean => {
  if (result !== "saved") toast.error(REFUSALS[result]);
  else if (success !== undefined) toast.success(success);
  return result === "saved";
};
