import { GameCatalog } from "@sslo/content/catalog";
import { Database } from "@sslo/database/Database";
import { contentRevisions, databaseSeed, groupMembers } from "@sslo/database/schema";
import { asc } from "drizzle-orm";
import { Effect, Schema } from "effect";

/** What players could collect in the original game. It is the first publication of every database. */
export const readOriginalCatalog = Effect.gen(function* () {
  const { db } = yield* Database;
  const [first] = yield* db
    .select({ catalog: contentRevisions.catalog })
    .from(contentRevisions)
    .orderBy(asc(contentRevisions.id))
    .limit(1);
  return first && (yield* Schema.decodeUnknownEffect(GameCatalog)(first.catalog));
});

/**
 * Which seed a database was filled from, or undefined for a new one.
 *
 * Databases from before this was written down are told apart by the artists of the original groups. The fan build had
 * mixed up four members of ARTMS, and everything we made starts with giving them their right names. The panel can add,
 * rename and move nearly everything, but never makes someone else out of a member who is there. So no work in the panel
 * looks like this, and it can be seen before anything of ours is published.
 */
export const seedOf = Effect.gen(function* () {
  const { db } = yield* Database;
  const [record] = yield* db.select().from(databaseSeed);
  if (record !== undefined) return record.seed;
  const original = yield* readOriginalCatalog;
  if (original === undefined) return undefined;
  const members = yield* db.select().from(groupMembers);
  const artists = new Map(members.map(({ code, artistCode }) => [code, artistCode]));
  const isOurs = original.groups
    .flatMap((group) => group.members)
    .some(({ code, artist }) => (artists.get(code) ?? artist) !== artist);
  return isOurs ? "custom" : "retail";
});
