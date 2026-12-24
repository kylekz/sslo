import { addDays, startOfDay } from "@sslo/content/koreanDays";

/** The game runs on Korean time, so every date in the panel does too. */
const KOREA = "Asia/Seoul";

const numbers = new Intl.NumberFormat("en");
const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: KOREA,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The server and the browser may put commas in different places, so only the parts come from them. */
const partsOf = (time: number) =>
  new Map(parts.formatToParts(time).map(({ type, value }) => [type, value]));

export const formatNumber = (value: number): string => numbers.format(value);

/** With its sign, such as +50. */
export const formatChange = (value: number): string =>
  `${value > 0 ? "+" : "−"}${numbers.format(Math.abs(value))}`;

export const formatDay = (day: string): string => {
  const found = partsOf(startOfDay(day));
  return `${found.get("weekday")} ${found.get("day")} ${found.get("month")}`;
};

/** The last day something is on, from the first day it is gone. */
export const formatLastDay = (endsOn: string): string => formatDay(addDays(endsOn, -1));

export const formatDate = (time: number): string => {
  const found = partsOf(time);
  return `${found.get("day")} ${found.get("month")} ${found.get("year")}`;
};

export const formatTime = (time: number): string => {
  const found = partsOf(time);
  return `${formatDate(time)}, ${found.get("hour")}:${found.get("minute")}`;
};

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** Minutes and seconds, such as 1:27. */
export const formatLength = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
