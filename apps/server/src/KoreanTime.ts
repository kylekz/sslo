import { DateTime, Effect } from "effect";

/** The game's days, weeks and months turn over at midnight in Korea, wherever the player is. */
const SEOUL = DateTime.zoneMakeNamedUnsafe("Asia/Seoul");

export const now: Effect.Effect<DateTime.Zoned> = Effect.map(DateTime.now, DateTime.setZone(SEOUL));

export const at = (time: number): DateTime.Zoned =>
  DateTime.makeZonedUnsafe(time, { timeZone: SEOUL });

/** Formatted as YYYY-MM-DD. */
export const day = (time: DateTime.Zoned): string => DateTime.formatIsoDate(time);

/** Formatted as the number YYYYMM, which is how the client labels monthly records. */
export const month = (time: DateTime.Zoned): number => {
  const parts = DateTime.toParts(time);
  return parts.year * 100 + parts.month;
};

/** Missions and the weekly league change at two in the morning, when few people play. */
const RESET_HOUR = 2;

/** The day a mission belongs to, which is still yesterday until two in the morning. */
export const missionDay = (time: DateTime.Zoned): string =>
  day(DateTime.subtract(time, { hours: RESET_HOUR }));

/** When that day began. */
export const missionDayStart = (time: DateTime.Zoned): Date =>
  DateTime.toDateUtc(
    DateTime.add(DateTime.startOf(DateTime.subtract(time, { hours: RESET_HOUR }), "day"), {
      hours: RESET_HOUR,
    }),
  );

/** The Monday that the current mission and league week started on. */
export const week = (time: DateTime.Zoned): string =>
  day(
    DateTime.startOf(DateTime.subtract(time, { hours: RESET_HOUR }), "week", { weekStartsOn: 1 }),
  );

/** When a league week starts and ends, from the date of its Monday. */
export const weekBounds = (monday: string) => {
  const midnight = DateTime.makeZonedUnsafe(`${monday}T00:00:00`, {
    timeZone: SEOUL,
    adjustForTimeZone: true,
  });
  const start = DateTime.add(midnight, { hours: RESET_HOUR });
  return {
    start: DateTime.toDateUtc(start),
    end: DateTime.toDateUtc(DateTime.add(start, { days: 7 })),
  };
};

/** When a month starts and ends, from the number YYYYMM. */
export const monthBounds = (month: number) => {
  const start = DateTime.makeZonedUnsafe(
    `${Math.floor(month / 100)}-${`${month % 100}`.padStart(2, "0")}-01T00:00:00`,
    { timeZone: SEOUL, adjustForTimeZone: true },
  );
  return {
    start: DateTime.toDateUtc(start),
    end: DateTime.toDateUtc(DateTime.add(start, { months: 1 })),
  };
};

export const startOfDay = (time: DateTime.Zoned): Date =>
  DateTime.toDateUtc(DateTime.startOf(time, "day"));

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

/** The ISO week as the number YYYYWW. A week belongs to the year that its Thursday is in. */
export const weekNumber = (time: DateTime.Zoned): number => {
  const thursday = DateTime.add(DateTime.startOf(time, "week", { weekStartsOn: 1 }), { days: 3 });
  const { year } = DateTime.toParts(thursday);
  const elapsed = thursday.epochMilliseconds - DateTime.startOf(thursday, "year").epochMilliseconds;
  return year * 100 + Math.floor(elapsed / MS_PER_WEEK) + 1;
};
