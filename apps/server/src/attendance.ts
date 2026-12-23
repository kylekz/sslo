import { z } from "zod";
import { db } from "./db";
import { koreanDate } from "./koreanTime";

export function recordAttendance(accountId: number): void {
  db.query("INSERT OR IGNORE INTO attendance (accountId, date) VALUES ($accountId, $date)").run({ accountId, date: koreanDate() });
}

/** Days of the current month, starting at 1. */
export function attendedDays(accountId: number): number[] {
  const rows = db
    .query("SELECT CAST(substr(date, 9) AS INTEGER) AS day FROM attendance WHERE accountId = $accountId AND date LIKE $month")
    .all({ accountId, month: `${koreanDate().slice(0, 7)}-%` });
  return z.array(z.object({ day: z.number() })).parse(rows).map((row) => row.day);
}
