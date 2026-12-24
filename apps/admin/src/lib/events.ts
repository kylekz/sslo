import type { $fetchEvents } from "@/lib/functions/events";

export type EventSummary = Awaited<ReturnType<typeof $fetchEvents>>[number];

/** The picture in the game's list of events, which has no calendars. */
export const bannerOf = (event: EventSummary): string | null =>
  event.kind === "calendar" ? null : event.banner;

/** Whether an event has everything that the game needs. */
export const canRun = (event: EventSummary): boolean =>
  event.kind === "calendar" || event.banner !== null;
