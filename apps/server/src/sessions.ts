import { db } from "./db";

export function openSession(accountId: number): string {
  const token = crypto.randomUUID();
  db.query("INSERT INTO sessions (token, accountId) VALUES ($token, $accountId)").run({ token, accountId });
  return token;
}

export function isSession(accountId: number, token: string): boolean {
  return db.query("SELECT 1 FROM sessions WHERE token = $token AND accountId = $accountId").get({ token, accountId }) !== null;
}
