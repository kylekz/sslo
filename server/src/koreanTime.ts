/** The game's days and months start at midnight in Korea, wherever the player is. */
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

/** Formatted as YYYY-MM-DD. */
export function koreanDate(): string {
  return date.format(new Date());
}

/** Formatted as the number YYYYMM. The client drops monthly records that carry any other month. */
export function koreanMonth(): number {
  return Number(koreanDate().slice(0, 7).replace("-", ""));
}
