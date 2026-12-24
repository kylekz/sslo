/**
 * Starts the game server and the admin panel for the emulator, with a database and game files of their own, so nothing
 * you try reaches the ones an iPhone plays on: bun run sandbox <name> [delete]
 */
import { SQL } from "bun";
import { existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const REPOSITORY = join(import.meta.dir, "../..");
const FILES = join(REPOSITORY, "work/sandbox");
const GAME = "http://127.0.0.1:8080";
const PANEL = "http://localhost:3100";
const POSTGRES = "postgres://sslo:sslo@127.0.0.1:5442";
/** The emulator's name for this computer. The patched game was built with it. */
const PUBLIC_URL = "http://10.0.2.2:8080";
const PATIENCE = 60_000;

const [name = "", option] = process.argv.slice(2);
if (!/^[a-z][a-z0-9]{1,20}$/.test(name) || (option !== undefined && option !== "delete")) {
  console.error("Usage: bun run sandbox <name> [delete], with a name of small letters and numbers");
  process.exit(1);
}
const database = `sandbox_${name}`;
const loginFile = join(FILES, `${name}.login`);
const logFile = (app: "server" | "admin") => join(FILES, `${name}.${app}.log`);

const postgres = new SQL(`${POSTGRES}/postgres`);
const [existing] = await postgres`select 1 from pg_database where datname = ${database}`;
if (option === "delete") {
  await postgres`drop database if exists ${postgres(database)}`;
  for (const file of [loginFile, logFile("server"), logFile("admin")])
    rmSync(file, { force: true });
  console.warn(`Deleted ${database}.`);
  process.exit(0);
}

for (const url of [GAME, PANEL]) {
  const isTaken = await fetch(url).then(
    () => true,
    () => false,
  );
  if (isTaken) {
    const { stdout } = Bun.spawnSync(["docker", "compose", "ps", "--quiet", "caddy"], {
      cwd: REPOSITORY,
    });
    console.error(
      stdout.length > 0
        ? "The containers of docker compose have the port. `docker compose stop caddy` frees it, and `docker compose start caddy` brings them back."
        : `Something already answers at ${url}. Find out whose it is before you stop it.`,
    );
    process.exit(1);
  }
}

if (existing === undefined) await postgres`create database ${postgres(database)}`;
await postgres.end();

const env = {
  ...process.env,
  DATABASE_URL: `${POSTGRES}/${database}`,
  CONTENT_ROOT: FILES,
  PUBLIC_URL,
  HOST: "127.0.0.1",
};

mkdirSync(join(FILES, "work"), { recursive: true });
for (const folder of ["app", "fan"]) {
  const link = join(FILES, "work", folder);
  if (!existsSync(link)) symlinkSync(join(REPOSITORY, "work", folder), link);
}
const assets = Bun.spawnSync(
  ["python3", join(import.meta.dir, "build_assets.py"), `${PUBLIC_URL}/cdn`],
  { env, stderr: "inherit" },
);
if (!assets.success) process.exit(1);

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
  const { success } = Bun.spawnSync(["bun", "run", "admin", id], {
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
