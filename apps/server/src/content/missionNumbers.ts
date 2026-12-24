import { type EventRun, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import {
  FIRST_NEW_MISSION,
  LAST_MISSION,
  type MissionEvent,
  missionsIn,
} from "@sslo/content/missions";
import { passMissions, type StarPass } from "@sslo/content/passes";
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

/** What the tables of a publication are made from. */
export type Publication = Pick<Revision, "content" | "catalog" | "publishedAt">;

/** Runs that were not over when the publication came out. */
const openRuns = ({ content, publishedAt }: Publication): ReadonlyArray<EventRun> =>
  content.events
    .filter(({ endsAt }) => momentOf(endsAt) > publishedAt)
    .toSorted((one, other) => one.id - other.id);

/**
 * Gives the missions of all runs their numbers in the game, which only has room for 16 bits. They only have to be
 * unique within one publication, because its table replaces the one before. So runs that were over when it was
 * published need none, and the numbers never run out, unless hundreds of events are planned at once.
 */
export const numberedRuns = (publication: Publication): ReadonlyArray<NumberedRun> => {
  const { catalog } = publication;
  const runs = openRuns(publication);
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

/** A run of a star pass, and the numbers that the game knows its missions and levels by. */
export type NumberedPass = {
  readonly run: EventRun;
  readonly pass: StarPass;
  /** The numbers of its first mission and of its first level. The others follow in their order. */
  readonly firstMission: number;
  readonly firstLevel: number;
};

/** Does the same for star passes. Their missions and levels are in tables of their own, so each kind counts for itself. */
export const numberedPasses = (publication: Publication): ReadonlyArray<NumberedPass> => {
  const numbered: Array<NumberedPass> = [];
  let [firstMission, firstLevel] = [FIRST_NEW_MISSION, FIRST_NEW_MISSION];
  for (const run of openRuns(publication)) {
    for (const pass of publication.catalog.events) {
      if (pass.kind !== "star_pass" || !isRunOf(run, pass)) continue;
      const nextMission = firstMission + passMissions(pass).length;
      const nextLevel = firstLevel + pass.levels.length;
      if (Math.max(nextMission, nextLevel) - 1 > LAST_MISSION) return numbered;
      numbered.push({ run, pass, firstMission, firstLevel });
      [firstMission, firstLevel] = [nextMission, nextLevel];
    }
  }
  return numbered;
};
