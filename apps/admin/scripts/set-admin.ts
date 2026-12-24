/** Lets a member sign in to the admin panel, or stops them. In its Docker image: bun scripts/set-admin.ts <ID> [off] */
import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Effect } from "effect";

const change = Effect.fn("setAdmin")(function* (username: string, isAdmin: boolean) {
  const { db } = yield* Database;
  const [member] = yield* db
    .update(memberships)
    .set({ isAdmin })
    .where(eq(sql`lower(${memberships.username})`, username.toLowerCase()))
    .returning();
  if (member === undefined) return yield* Effect.fail(new Error(`There is no ID ${username}`));
  if (!isAdmin) yield* db.delete(adminSessions).where(eq(adminSessions.membershipId, member.id));
  return `${member.username} ${isAdmin ? "can" : "can no longer"} sign in to the admin panel`;
});

export const setAdmin = (username: string, isAdmin: boolean): Promise<string> =>
  Effect.runPromise(Effect.provide(change(username, isAdmin), Database.layer));

if (import.meta.main) {
  const [username = "", option] = process.argv.slice(2);
  console.info(await setAdmin(username, option !== "off"));
}
