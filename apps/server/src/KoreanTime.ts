import { DateTime, Effect } from "effect";

/** The game's days, weeks and months turn over at midnight in Korea, wherever the player is. */
const SEOUL = DateTime.zoneMakeNamedUnsafe("Asia/Seoul");

export const now: Effect.Effect<DateTime.Zoned> = Effect.map(DateTime.now, DateTime.setZone(SEOUL));

export const fromMillis = (millis: number): DateTime.Zoned => DateTime.makeZonedUnsafe(millis, { timeZone: SEOUL });

/** Formatted as YYYY-MM-DD. */
export const day = (time: DateTime.Zoned): string => DateTime.formatIsoDate(time);

/** Formatted as the number YYYYMM, which is how the client labels monthly records. */
export const month = (time: DateTime.Zoned): number => {
  const parts = DateTime.toParts(time);
  return parts.year * 100 + parts.month;
};
