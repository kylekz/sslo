/** Lets a member sign in to the admin panel, or stops them: bun run admin <username> [off] */
import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Effect } from "effect";

const [username, option] = process.argv.slice(2);
if (username === undefined || (option !== undefined && option !== "off")) {
  console.error("Usage: bun run admin <username> [off]");
  process.exit(1);
}

const setAdmin = Effect.gen(function* () {
  const { db } = yield* Database;
  const isAdmin = option !== "off";
  const [member] = yield* db
    .update(memberships)
    .set({ isAdmin })
    .where(eq(sql`lower(${memberships.username})`, username.toLowerCase()))
    .returning();
  if (member === undefined) return `There is no member called ${username}.`;
  if (!isAdmin) yield* db.delete(adminSessions).where(eq(adminSessions.membershipId, member.id));
  return `${member.username} ${isAdmin ? "can" : "can no longer"} sign in to the admin panel.`;
});

console.info(await Effect.runPromise(Effect.provide(setAdmin, Database.layer)));
