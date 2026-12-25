import { BunCrypto } from "@effect/platform-bun";
import { ADMIN_SESSION_COOKIE } from "@sslo/auth/AdminSessions";
import { Tokens } from "@sslo/auth/Tokens";
import { Database } from "@sslo/database/Database";
import { adminSessions, memberships } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Config, DateTime, Effect, Layer, Schema } from "effect";
/** Runs scripts inside a page of the admin panel, for what is in custom/. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { runInPage } from "./chrome";

export const REPOSITORY = join(import.meta.dir, "../../..");
const PANEL_FOLDER = join(import.meta.dir, "..");
const PATIENCE = 60_000;

/** Reads custom/<folder>/<file>, and checks that every picture and song it needs is there. */
export const readDescription = async <A>(
  { folder, file }: { readonly folder: string; readonly file: string },
  schema: Schema.Decoder<A>,
  filesOf: (description: A) => ReadonlyArray<string>,
): Promise<A> => {
  const source = Bun.file(join(REPOSITORY, "custom", folder, file));
  if (!(await source.exists()))
    throw new Error(`custom/${folder}/${file} is missing. docs/new-content.md shows what goes in`);
  const description = Schema.decodeUnknownSync(Schema.fromJsonString(schema))(await source.text());
  const missing = filesOf(description).filter((path) => !existsSync(join(REPOSITORY, path)));
  if (missing.length > 0) throw new Error(`These files are missing:\n  ${missing.join("\n  ")}`);
  return description;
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

/** Runs code in a page of the panel, with a login of its own, which only works if both use the same database. */
const runSignedIn = Effect.fn("runSignedIn")(function* (panel: string, code: string) {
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
          runInPage(`${panel}/sign-in`, { name: ADMIN_SESSION_COOKIE, value: token }, code),
        catch: (cause) => new Error(cause instanceof Error ? cause.message : String(cause)),
      }),
    ({ hash }) => Effect.orDie(db.delete(adminSessions).where(eq(adminSessions.tokenHash, hash))),
  );
});

const Services = Tokens.layer.pipe(
  Layer.provideMerge(Database.layer),
  Layer.provide(BunCrypto.layer),
);

/** Starts a panel and runs one piece of code after the other in it. */
export const runInPanel = async (pieces: ReadonlyArray<string>): Promise<void> => {
  // Whoever forgot to choose a sandbox should notice it here
  const { host, pathname } = await Effect.runPromise(Config.URL("DATABASE_URL"));
  console.info(`Database ${pathname.slice(1)} at ${host}`);
  await withPanel(async (panel) => {
    for (const code of pieces)
      await Effect.runPromise(runSignedIn(panel, code).pipe(Effect.provide(Services)));
  });
};
