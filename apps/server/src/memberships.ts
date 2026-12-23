import { z } from "zod";
import { db } from "./db";

const HOUR = 60 * 60 * 1000;
const LIFETIME = { access: 24 * HOUR, refresh: 90 * 24 * HOUR };

const membership = z.object({
  id: z.number(),
  username: z.string(),
  passwordHash: z.string(),
  email: z.string().nullable(),
  isVerified: z.coerce.boolean(),
  /** Null until the player has a game account. */
  accountId: z.number().nullable(),
});

export type Membership = z.infer<typeof membership>;
export type Tokens = { access: string; refresh: string; expiresInSeconds: number };

export function findByUsername(username: string): Membership | null {
  return membership.nullable().parse(db.query("SELECT * FROM memberships WHERE username = $username").get({ username }));
}

export async function createMembership(username: string, password: string): Promise<void> {
  const passwordHash = await Bun.password.hash(password);
  db.query("INSERT INTO memberships (username, passwordHash) VALUES ($username, $passwordHash)").run({ username, passwordHash });
}

export async function signIn(username: string, password: string): Promise<Membership | null> {
  const found = findByUsername(username);
  if (found === null || !(await Bun.password.verify(password, found.passwordHash))) return null;
  return found;
}

export function isEmailTaken(email: string, except: Membership): boolean {
  return db.query("SELECT 1 FROM memberships WHERE email = $email AND id != $id").get({ email, id: except.id }) !== null;
}

export function setEmail(id: number, email: string): void {
  db.query("UPDATE memberships SET email = $email WHERE id = $id").run({ id, email });
}

export function verifyEmail(email: string): boolean {
  return db.query("UPDATE memberships SET isVerified = 1 WHERE email = $email").run({ email }).changes === 1;
}

export function linkAccount(id: number, accountId: number): void {
  db.query("UPDATE memberships SET accountId = $accountId WHERE id = $id").run({ id, accountId });
}

export function issueTokens(membershipId: number): Tokens {
  const insert = db.query(
    "INSERT INTO membershipTokens (token, membershipId, kind, expiresAt) VALUES ($token, $membershipId, $kind, $expiresAt)",
  );
  const issue = (kind: "access" | "refresh"): string => {
    const token = crypto.randomUUID();
    insert.run({ token, membershipId, kind, expiresAt: Date.now() + LIFETIME[kind] });
    return token;
  };
  return { access: issue("access"), refresh: issue("refresh"), expiresInSeconds: LIFETIME.access / 1000 };
}

export function findByToken(token: string, kind: "access" | "refresh"): Membership | null {
  const row = db
    .query(
      `SELECT memberships.* FROM memberships JOIN membershipTokens ON membershipId = memberships.id
       WHERE token = $token AND kind = $kind AND expiresAt > $now`,
    )
    .get({ token, kind, now: Date.now() });
  return membership.nullable().parse(row);
}
