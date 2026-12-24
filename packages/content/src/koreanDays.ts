import { Schema } from "effect";

/** A date in Korea, written as YYYY-MM-DD. Written this way, dates also sort in the right order. */
export const KoreanDay = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
);

const OFFSET = 9 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

/** The moment a date begins in Korea, which has no summer time. */
export const startOfDay = (day: string): number => Date.parse(`${day}T00:00:00Z`) - OFFSET;

export const dayAt = (time: number): string => new Date(time + OFFSET).toISOString().slice(0, 10);

export const addDays = (day: string, days: number): string => dayAt(startOfDay(day) + days * DAY);

export const daysBetween = (from: string, to: string): number =>
  Math.round((startOfDay(to) - startOfDay(from)) / DAY);

/** A date and a time in Korea, written as YYYY-MM-DDTHH:MM, like in the fields of browsers. These sort as well. */
export const KoreanMinute = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/),
);

export const momentOf = (minute: string): number => Date.parse(`${minute}:00Z`) - OFFSET;

export const minuteAt = (time: number): string =>
  new Date(time + OFFSET).toISOString().slice(0, 16);
