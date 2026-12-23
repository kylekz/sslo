import { z } from "zod";
import { db } from "./db";

/** The game's days start at midnight in Korea, wherever the player is. */
const koreanDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

function today(): string {
  return koreanDate.format(new Date());
}

export function recordAttendance(accountId: number): void {
  db.query("INSERT OR IGNORE INTO attendance (accountId, date) VALUES ($accountId, $date)").run({ accountId, date: today() });
}

/** Days of the current month, starting at 1. */
export function attendedDays(accountId: number): number[] {
  const rows = db
    .query("SELECT CAST(substr(date, 9) AS INTEGER) AS day FROM attendance WHERE accountId = $accountId AND date LIKE $month")
    .all({ accountId, month: `${today().slice(0, 7)}-%` });
  return z.array(z.object({ day: z.number() })).parse(rows).map((row) => row.day);
}
