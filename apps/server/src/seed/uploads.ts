import { EDGE_SIZES, edgePath, uploadName } from "@sslo/content/pictures";
import { Database } from "@sslo/database/Database";
import { cardEdges, pictures, songFiles } from "@sslo/database/schema";
import { eq, getTableName } from "drizzle-orm";
import { Effect, FileSystem } from "effect";
import { basename, join } from "node:path";
import type { CustomSeed } from "./customSeed.ts";
import { seedFolders } from "./folders.ts";
import { SeedError } from "./SeedError.ts";

/** Something uploaded in the admin panel. Rows refer to it by a path that contains the hash of its content. */
export type Upload = {
  readonly hash: string;
  /** One, or one for each size of a card's border. Then the hash is that of all sizes together. */
  readonly paths: ReadonlyArray<string>;
};

const UPLOADED = /\/custom\/([0-9a-f]{64})\.(?:png|ogg|seq)/g;

/** Everything that new and changed rows refer to. */
export const uploadsOf = (changes: CustomSeed["changes"]): ReadonlyArray<Upload> => {
  const found = new Map<string, Upload>();
  for (const [table, { added, changed }] of changes) {
    for (const [path, hash = ""] of JSON.stringify([added, changed]).matchAll(UPLOADED)) {
      const isEdge = table === getTableName(cardEdges);
      found.set(path, {
        hash,
        paths: isEdge ? EDGE_SIZES.map((size) => edgePath(path, size)) : [path],
      });
    }
  }
  return [...found.values()];
};

/** Each file has the name it has in the panel, which is the hash of its content. */
const uploadFile = (path: string) =>
  Effect.map(seedFolders, ({ beatmaps, media }) =>
    join(path.endsWith(".seq") ? beatmaps : media, basename(path)),
  );

/** On a new computer all files are missing at once, so an error only names the first ones. */
const MOST_NAMED = 5;

/** Copies uploads from the seed's files into the database. Adds nothing if one of them is missing. */
export const addUploads = Effect.fn("addUploads")(function* (uploads: ReadonlyArray<Upload>) {
  const { db } = yield* Database;
  const files = yield* FileSystem.FileSystem;

  const problems: Array<string> = [];
  const found: Array<{ readonly path: string; readonly content: Buffer }> = [];
  for (const { hash, paths } of uploads) {
    const hasher = new Bun.CryptoHasher("sha256");
    const parts: typeof found = [];
    for (const path of paths) {
      const file = yield* uploadFile(path);
      if (yield* files.exists(file)) {
        const content = Buffer.from(yield* files.readFile(file));
        hasher.update(content);
        parts.push({ path, content });
      } else problems.push(`${file} is missing`);
    }
    if (parts.length < paths.length) continue;
    if (hasher.digest("hex") === hash) found.push(...parts);
    else problems.push(`${yield* uploadFile(paths[0] ?? hash)} is damaged`);
  }
  if (problems.length > 0) {
    const others = problems.length - MOST_NAMED;
    return yield* new SeedError({
      message: [
        "The custom seed is not complete:",
        ...problems.slice(0, MOST_NAMED),
        ...(others > 0 ? [`and ${others} more`] : []),
      ].join("\n  "),
    });
  }

  for (const { path, content } of found) {
    const picture = uploadName(path);
    yield* picture === undefined
      ? db
          .insert(songFiles)
          .values({ name: basename(path), content })
          .onConflictDoNothing()
      : db.insert(pictures).values({ name: picture, png: content }).onConflictDoNothing();
  }
});

/** Writes uploads from the database to the seed's files. Beatmaps that nothing uses any more stay in git's history. */
export const saveUploads = Effect.fn("saveUploads")(function* (uploads: ReadonlyArray<Upload>) {
  const { db } = yield* Database;
  const files = yield* FileSystem.FileSystem;
  const { beatmaps, media } = yield* seedFolders;
  yield* files.makeDirectory(beatmaps, { recursive: true });
  yield* files.makeDirectory(media, { recursive: true });
  const all = uploads.flatMap(({ paths }) => paths);
  for (const path of all) {
    const picture = uploadName(path);
    const [found] =
      picture === undefined
        ? yield* db
            .select({ content: songFiles.content })
            .from(songFiles)
            .where(eq(songFiles.name, basename(path)))
        : yield* db
            .select({ content: pictures.png })
            .from(pictures)
            .where(eq(pictures.name, picture));
    if (found === undefined)
      return yield* new SeedError({ message: `The database has no ${path}, which it refers to` });
    yield* files.writeFile(yield* uploadFile(path), found.content);
  }
  const used = new Set(all.map((path) => basename(path)));
  for (const name of yield* files.readDirectory(beatmaps)) {
    if (!used.has(name)) yield* files.remove(join(beatmaps, name));
  }
});
