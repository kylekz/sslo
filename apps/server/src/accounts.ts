import { z } from "zod";
import { giveStarterDeck } from "./cards";
import { db } from "./db";

const account = z.object({
  id: z.number(),
  userId: z.string(),
  secret: z.string(),
  /** Null until the player finishes the nickname screen. */
  nickname: z.string().nullable(),
  language: z.number(),
  createdAt: z.number(),
});

export type Account = z.infer<typeof account>;

export function createGuest(): Account {
  const row = db
    .query("INSERT INTO accounts (userId, secret, createdAt) VALUES ($userId, $secret, $createdAt) RETURNING *")
    .get({ userId: `guest-${crypto.randomUUID()}`, secret: crypto.randomUUID(), createdAt: Date.now() });
  const guest = account.parse(row);
  giveStarterDeck(guest.id);
  return guest;
}

export function findByCredentials(userId: string, secret: string): Account | null {
  const row = db.query("SELECT * FROM accounts WHERE userId = $userId AND secret = $secret").get({ userId, secret });
  return account.nullable().parse(row);
}

export function findById(id: number): Account {
  return account.parse(db.query("SELECT * FROM accounts WHERE id = $id").get({ id }));
}

export function isNicknameTaken(nickname: string): boolean {
  return db.query("SELECT 1 FROM accounts WHERE nickname = $nickname").get({ nickname }) !== null;
}

export function setProfile(id: number, nickname: string, language: number): void {
  db.query("UPDATE accounts SET nickname = $nickname, language = $language WHERE id = $id").run({ id, nickname, language });
}

export function setLanguage(id: number, language: number): void {
  db.query("UPDATE accounts SET language = $language WHERE id = $id").run({ id, language });
}
