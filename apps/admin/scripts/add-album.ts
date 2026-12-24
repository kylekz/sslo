import { BunCrypto } from "@effect/platform-bun";
import { ADMIN_SESSION_COOKIE } from "@sslo/auth/AdminSessions";
import { Tokens } from "@sslo/auth/Tokens";
import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Config, DateTime, Effect, Layer, Schema } from "effect";
/** Brings albums from custom/ into the admin panel, or up to date there. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Album, filesOf } from "./add-album/album";
import { runInPage } from "./chrome";

const REPOSITORY = join(import.meta.dir, "../../..");
const PANEL_FOLDER = join(import.meta.dir, "..");
const PATIENCE = 60_000;

export interface AddOptions {
  readonly isPublishing: boolean;
  readonly isReplacingSongs: boolean;
}

const readAlbum = async (folder: string): Promise<Album> => {
  const description = Bun.file(join(REPOSITORY, "custom", folder, "album.json"));
  if (!(await description.exists()))
    throw new Error(
      `custom/${folder}/album.json is missing. docs/new-content.md shows what goes in`,
    );
  const album = Schema.decodeUnknownSync(Schema.fromJsonString(Album))(await description.text());
  const { members, songs, ...pictures } = filesOf(folder, album);
  const files = [...Object.values(pictures), ...[...members, ...songs].flatMap(Object.values)];
  const missing = files.filter((file) => !existsSync(join(REPOSITORY, file)));
  if (missing.length > 0) throw new Error(`These files are missing:\n  ${missing.join("\n  ")}`);
  return album;
};

const findFreePort = async (): Promise<number> => {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const { port } = server;
  await server.stop();
  if (port === undefined) throw new Error("There is no free port");
  return port;
};

/**
 * Runs a panel of its own for the import, with the same settings and so the same database as this script. The finished
 * panel in Docker does not hand out its source files, which draw the pictures.
 */
const withPanel = async (use: (address: string) => Promise<void>): Promise<void> => {
  const port = await findFreePort();
  const address = `http://localhost:${port}`;
  const panel = Bun.spawn(["bun", "--bun", "node_modules/vite/bin/vite.js", "--port", `${port}`], {
    cwd: PANEL_FOLDER,
    stdio: ["ignore", "ignore", "inherit"],
  });
  try {
    const end = Date.now() + PATIENCE;
    const isReady = () =>
      fetch(`${address}/sign-in`).then(
        ({ ok }) => ok,
        () => false,
      );
    while (!(await isReady())) {
      if (panel.exitCode !== null || Date.now() > end) throw new Error("The panel did not start");
      await Bun.sleep(100);
    }
    await use(address);
  } finally {
    panel.kill();
    await panel.exited;
  }
};

const add = Effect.fn("addAlbum")(function* (
  panel: string,
  folder: string,
  album: Album,
  options: AddOptions,
) {
  const { db } = yield* Database;
  const tokens = yield* Tokens;
  const [admin] = yield* db
    .select()
    .from(memberships)
    .where(eq(memberships.isAdmin, true))
    .orderBy(asc(memberships.id))
    .limit(1);
  if (admin === undefined)
    return yield* Effect.fail(
      new Error("Nobody can sign in to the panel yet. `sslo admin <ID>` changes that"),
    );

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
            `${panel}/sign-in`,
            { name: ADMIN_SESSION_COOKIE, value: token },
            `return import("/scripts/add-album/page.ts").then((page) => page.addAlbum(${JSON.stringify(album)}, ${JSON.stringify({ ...options, repository: REPOSITORY, folder })}));`,
          ),
        catch: (cause) => new Error(cause instanceof Error ? cause.message : String(cause)),
      }),
    ({ hash }) => Effect.orDie(db.delete(adminSessions).where(eq(adminSessions.tokenHash, hash))),
  );
});

const Services = Tokens.layer.pipe(
  Layer.provideMerge(Database.layer),
  Layer.provide(BunCrypto.layer),
);

/** Publishes after the last one, so that players do not get the texts of the game again for each album. */
export const addAlbums = async (
  folders: ReadonlyArray<string>,
  { isPublishing, isReplacingSongs }: AddOptions,
): Promise<void> => {
  // Reads all of them first, so that a missing file does not stop the work halfway
  const albums = await Promise.all(
    folders.map(async (folder) => ({ folder, album: await readAlbum(folder) })),
  );
  // Whoever forgot to choose a sandbox should notice it here
  const { host, pathname } = await Effect.runPromise(Config.URL("DATABASE_URL"));
  console.info(`Database ${pathname.slice(1)} at ${host}`);
  await withPanel(async (panel) => {
    for (const [index, { folder, album }] of albums.entries()) {
      const isLast = index === albums.length - 1;
      await Effect.runPromise(
        add(panel, folder, album, { isPublishing: isPublishing && isLast, isReplacingSongs }).pipe(
          Effect.provide(Services),
        ),
      );
    }
  });
};
