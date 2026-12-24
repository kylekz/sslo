import { BunCrypto } from "@effect/platform-bun";
import { ADMIN_SESSION_COOKIE } from "@sslo/auth/AdminSessions";
import { Tokens } from "@sslo/auth/Tokens";
import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Config, DateTime, Effect, Layer, Schema } from "effect";
/**
 * Brings an album from custom/ into the admin panel, or up to date there:
 * bun run add:album <folder> [--publish] [--replace-songs]
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Album, filesOf } from "./add-album/album";
import { runInPage } from "./chrome";

const REPOSITORY = join(import.meta.dir, "../../..");
const PANEL = "http://localhost:3100";

const [folder, ...options] = process.argv.slice(2);
const known = ["--publish", "--replace-songs"];
const description = Bun.file(join(REPOSITORY, "custom", folder ?? "", "album.json"));
if (folder === undefined || options.some((option) => !known.includes(option))) {
  console.error("Usage: bun run add:album <folder in custom/> [--publish] [--replace-songs]");
  process.exit(1);
}
if (!(await description.exists())) {
  console.error(`custom/${folder}/album.json is missing. docs/new-content.md shows what goes in.`);
  process.exit(1);
}
const album = Schema.decodeUnknownSync(Schema.fromJsonString(Album))(await description.text());

const { members, songs, ...pictures } = filesOf(folder, album);
const files = [...Object.values(pictures), ...[...members, ...songs].flatMap(Object.values)];
const missing = files.filter((file) => !existsSync(join(REPOSITORY, file)));
if (missing.length > 0) {
  console.error(`These files are missing:\n  ${missing.join("\n  ")}`);
  process.exit(1);
}

// The panel in Docker is finished, and does not hand out its source files like the one for development
const script = await fetch(`${PANEL}/scripts/add-album/page.ts`).catch(() => undefined);
if (script?.ok !== true) {
  console.error(`This needs the panel from "bun run dev" or "bun run sandbox <name>" at ${PANEL}.`);
  process.exit(1);
}

const args = {
  repository: REPOSITORY,
  folder,
  isPublishing: options.includes("--publish"),
  isReplacingSongs: options.includes("--replace-songs"),
};

const addAlbum = Effect.gen(function* () {
  const { db } = yield* Database;
  const tokens = yield* Tokens;
  // Whoever forgot to choose a sandbox should notice it here
  const { host, pathname } = yield* Config.URL("DATABASE_URL");
  console.info(`Database ${pathname.slice(1)} at ${host}`);
  const [admin] = yield* db
    .select()
    .from(memberships)
    .where(eq(memberships.isAdmin, true))
    .orderBy(asc(memberships.id))
    .limit(1);
  if (admin === undefined) return yield* Effect.fail(new Error("nobody can sign in to the panel"));

  /** A login of its own, which the panel only accepts if it uses the same database. */
  const session = Effect.gen(function* () {
    const { token, hash } = yield* tokens.generate;
    const expiresAt = DateTime.toDateUtc(DateTime.add(yield* DateTime.now, { minutes: 10 }));
    yield* db.insert(adminSessions).values({ tokenHash: hash, membershipId: admin.id, expiresAt });
    return { token, hash };
  });
  yield* Effect.acquireUseRelease(
    session,
    ({ token }) =>
      Effect.tryPromise({
        try: () =>
          runInPage(
            `${PANEL}/sign-in`,
            { name: ADMIN_SESSION_COOKIE, value: token },
            `return import("/scripts/add-album/page.ts").then((page) => page.addAlbum(${JSON.stringify(album)}, ${JSON.stringify(args)}));`,
          ),
        catch: (cause) => new Error(cause instanceof Error ? cause.message : String(cause)),
      }),
    ({ hash }) => Effect.orDie(db.delete(adminSessions).where(eq(adminSessions.tokenHash, hash))),
  );
});

await Effect.runPromise(
  addAlbum.pipe(
    Effect.provide(
      Tokens.layer.pipe(Layer.provideMerge(Database.layer), Layer.provide(BunCrypto.layer)),
    ),
    Effect.catch((error) =>
      Effect.sync(() => {
        console.error(error.message);
        process.exitCode = 1;
      }),
    ),
  ),
);
