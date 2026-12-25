/**
 * Starts the game server and the admin panel for the emulator, with a database and game files of their own, so nothing
 * you try reaches the ones somebody plays on.
 */
import { SQL } from "bun";
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { EMULATOR_SERVER, SIMULATOR_SERVER } from "./game/addresses.ts";

const REPOSITORY = join(import.meta.dirname, "../..");
const FILES = join(REPOSITORY, "work/sandbox");
const GAME = SIMULATOR_SERVER;
const PANEL = "http://localhost:3100";
const POSTGRES = "postgres://sslo:sslo@127.0.0.1:5442";
const PATIENCE = 60_000;

const sandboxOf = (name: string) => {
  if (!/^[a-z][a-z0-9]{1,20}$/.test(name))
    throw new Error("The name of a sandbox has 2 to 21 small letters and numbers");
  return {
    database: `sandbox_${name}`,
    loginFile: join(FILES, `${name}.login`),
    logFile: (app: "server" | "admin") => join(FILES, `${name}.${app}.log`),
  };
};

export const deleteSandbox = async (name: string): Promise<void> => {
  const { database, loginFile, logFile } = sandboxOf(name);
  await using postgres = new SQL(`${POSTGRES}/postgres`);
  await postgres`drop database if exists ${postgres(database)}`;
  for (const file of [loginFile, logFile("server"), logFile("admin")])
    rmSync(file, { force: true });
  console.warn(`Deleted ${database}`);
};

interface SandboxOptions {
  /** Only a new one needs to know it. */
  readonly seed: "custom" | "retail" | undefined;
  /** Which game can reach it. The files for the game contain the address, so it is one or the other. */
  readonly isForSimulator: boolean;
}

/** Runs until it gets stopped, and everything is still there the next time. */
export const runSandbox = async (
  name: string,
  { seed, isForSimulator }: SandboxOptions,
): Promise<void> => {
  const { database, loginFile, logFile } = sandboxOf(name);
  const postgres = new SQL(`${POSTGRES}/postgres`);
  const [existing] = await postgres`select 1 from pg_database where datname = ${database}`;
  for (const url of [GAME, PANEL]) {
    const isTaken = await fetch(url).then(
      () => true,
      () => false,
    );
    if (isTaken) {
      const { stdout } = Bun.spawnSync(["docker", "compose", "ps", "--quiet", "caddy"], {
        cwd: REPOSITORY,
      });
      throw new Error(
        stdout.length > 0
          ? "The containers for development have the port. `docker compose stop caddy` frees it, and `docker compose start caddy` brings them back"
          : `Something already answers at ${url}. Find out whose it is before you stop it`,
      );
    }
  }

  if (existing === undefined) await postgres`create database ${postgres(database)}`;
  await postgres.end();

  const env = {
    ...process.env,
    DATABASE_URL: `${POSTGRES}/${database}`,
    CONTENT_ROOT: FILES,
    GAME_FILES: join(FILES, "work"),
    PUBLIC_URL: isForSimulator ? SIMULATOR_SERVER : EMULATOR_SERVER,
    HOST: "127.0.0.1",
  };

  mkdirSync(join(FILES, "work"), { recursive: true });
  mkdirSync(join(FILES, "content"), { recursive: true });
  for (const folder of ["content/dump", "content/seed", "custom"]) {
    mkdirSync(join(REPOSITORY, folder), { recursive: true });
    if (!existsSync(join(FILES, folder)))
      symlinkSync(join(REPOSITORY, folder), join(FILES, folder));
  }
  const tables = Bun.spawnSync([join(REPOSITORY, "apps/cli/bin/sslo"), "build", "tables"], {
    env,
    stderr: "inherit",
  });
  if (!tables.success) throw new Error("The tables could not be built");

  const filling = Bun.spawnSync(["bun", "scripts/seed.ts", ...(seed ? [seed] : [])], {
    cwd: join(REPOSITORY, "apps/server"),
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (!filling.success) {
    if (existing === undefined) await deleteSandbox(name);
    throw new Error("The sandbox did not start, see above");
  }

  const start = (app: "server" | "admin") => {
    const log = Bun.file(logFile(app));
    return Bun.spawn(["bun", "run", "dev"], {
      cwd: join(REPOSITORY, "apps", app),
      env,
      stdout: log,
      stderr: log,
    });
  };
  const apps = [start("server"), start("admin")];
  const stop = () => {
    for (const app of apps) app.kill();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  const waitFor = async (url: string) => {
    const end = Date.now() + PATIENCE;
    while (Date.now() < end) {
      const isReady = await fetch(url).then(
        ({ ok }) => ok,
        () => false,
      );
      if (isReady) return;
      await Bun.sleep(250);
    }
    stop();
    throw new Error(`${url} did not start. See the logs in ${FILES}`);
  };

  /** Makes an ID like the game does, and lets it sign in to the panel. */
  const makeAdmin = async () => {
    const id = `admin${Math.floor(100_000 + Math.random() * 900_000)}`;
    const pass = `Sandbox-${crypto.randomUUID().slice(0, 8)}`;
    await fetch(`${GAME}/id/account`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, pass }),
    });
    const { success } = Bun.spawnSync(["bun", "scripts/set-admin.ts", id], {
      cwd: join(REPOSITORY, "apps/admin"),
      env,
      stderr: "inherit",
    });
    if (!success) throw new Error("the panel got no admin");
    await Bun.write(loginFile, `ID: ${id}\nPassword: ${pass}\n`);
  };

  await waitFor(`${GAME}/health`);
  if (existing === undefined || !existsSync(loginFile)) await makeAdmin();
  await waitFor(`${PANEL}/sign-in`);

  console.warn(`
The sandbox "${name}" is running. Ctrl+C stops it, and everything is still there next time.

  Admin panel   ${PANEL}
  Sign in with  ${loginFile}
  Logs          ${logFile("server")}
                ${logFile("admin")}

Commands in another terminal need its database:

  export DATABASE_URL=${env.DATABASE_URL} CONTENT_ROOT=${FILES}
`);
  await Promise.race(apps.map(({ exited }) => exited));
  stop();
};
