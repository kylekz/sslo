import { type EventRun, isRunning } from "@sslo/content/events";
import type { Revision } from "../content/LiveContent.ts";

/** The clock of the game can be ahead of ours. It opens an event by itself, and needs what is in it then. */
export const CLOCK_TOLERANCE = 5_000;

/** Whether the game shows a run by the dates that it knows. */
export const isOn = (run: EventRun, time: number): boolean =>
  isRunning(run, time) || isRunning(run, time + CLOCK_TOLERANCE);

/**
 * Whether a run that the player's game knows is on. It only knows the dates that were published when it started, and a
 * later publication can only end it earlier.
 */
export const isStillOn = (run: EventRun, { content }: Revision, time: number): boolean =>
  isOn(run, time) && content.events.some((other) => other.id === run.id && isOn(other, time));
