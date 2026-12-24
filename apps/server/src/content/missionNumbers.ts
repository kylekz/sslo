import { type EventRun, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import {
  FIRST_NEW_MISSION,
  LAST_MISSION,
  type MissionEvent,
  missionsIn,
} from "@sslo/content/missions";
import type { Revision } from "./LiveContent.ts";

/** A run of an event with missions, and the numbers that the game knows its missions by. */
export type NumberedRun = {
  readonly run: EventRun;
  readonly event: MissionEvent;
  /** The number of its first mission. The others follow in their order. */
  readonly first: number;
  /** The number of the row that ends the page. It comes after all missions. */
  readonly last: number;
};

/**
 * Gives the missions of all runs their numbers in the game, which only has room for 16 bits. They only have to be
 * unique within one publication, because its table replaces the one before. So runs that were over when it was
 * published need none, and the numbers never run out, unless hundreds of events are planned at once.
 */
export const numberedRuns = ({
  content,
  catalog,
  publishedAt,
}: Pick<Revision, "content" | "catalog" | "publishedAt">): ReadonlyArray<NumberedRun> => {
  const runs = content.events
    .filter(({ endsAt }) => momentOf(endsAt) > publishedAt)
    .toSorted((one, other) => one.id - other.id);
  const numbered: Array<NumberedRun> = [];
  let next = FIRST_NEW_MISSION;
  for (const run of runs) {
    for (const event of catalog.events) {
      if (event.kind !== "missions" || !isRunOf(run, event)) continue;
      const last = next + missionsIn(event).length;
      if (last > LAST_MISSION) return numbered;
      numbered.push({ run, event, first: next, last });
      next = last + 1;
    }
  }
  return numbered;
};
