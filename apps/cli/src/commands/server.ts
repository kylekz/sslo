import { Config, Console, Effect, FileSystem, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { resolve } from "node:path";
import { attempt, refuse, REPOSITORY, run } from "../shell.ts";

const seed = Flag.Literals("seed", ["custom", "retail"]).pipe(
  Flag.optional,
  Flag.withDescription(
    "Only for a new database: the original game with everything we made, or without. It remembers the choice",
  ),
);

export const up = Command.make(
  "up",
  { seed },
  Effect.fn(function* (options) {
    const files = yield* FileSystem.FileSystem;
    const folder = yield* Config.String("GAME_FILES").pipe(Config.withDefault("work"));
    if (!(yield* files.exists(resolve(REPOSITORY, folder, "cdn/index.json"))))
      return yield* refuse(`there are no tables in ${folder}. Run "build tables" first`);
    // Before the server starts, which could only say in its log that a new database needs a choice
    const fill = ["run", "--rm", "--build", "server", "bun", "scripts/seed.ts"];
    yield* run("docker", ["compose", ...fill, ...Option.toArray(options.seed)]);
    yield* run("docker", ["compose", "up", "-d", "--build", "--wait"]);
    yield* Console.log(`
The game connects to  ${yield* Config.String("PUBLIC_URL")}
Admin panel           ${yield* Config.String("ADMIN_URL")}`);
  }),
).pipe(Command.withDescription("Start everything in Docker, or bring it up to date"));

export const compose = Command.make(
  "compose",
  { args: Argument.String("arguments").pipe(Argument.variadic()) },
  ({ args }) => run("docker", ["compose", ...args]),
).pipe(
  Command.withDescription("Anything else of Docker Compose, with the same settings"),
  Command.withExamples([
    { command: "sslo --prod compose -- logs -f server", description: "What the server says" },
  ]),
);

export const sandbox = Command.make(
  "sandbox",
  {
    name: Argument.String("name"),
    seed,
    isForSimulator: Flag.Boolean("simulator").pipe(
      Flag.withDefault(false),
      Flag.withDescription("For the iPhone simulator instead of the Android emulator"),
    ),
    isDeleting: Flag.Boolean("delete").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Remove its database instead"),
    ),
  },
  ({ name, isDeleting, isForSimulator, ...options }) =>
    attempt(async () => {
      const { deleteSandbox, runSandbox } = await import("@sslo/toolkit/sandbox");
      await (isDeleting
        ? deleteSandbox(name)
        : runSandbox(name, { seed: Option.getOrUndefined(options.seed), isForSimulator }));
    }),
).pipe(
  Command.withDescription("Run a server and a panel for an experiment, with their own database"),
);

export const admin = Command.make(
  "admin",
  {
    id: Argument.String("ID"),
    isOff: Flag.Boolean("off").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Stop them from signing in"),
    ),
  },
  ({ id, isOff }) =>
    attempt(async () => (await import("@sslo/admin/scripts/set-admin")).setAdmin(id, !isOff)).pipe(
      Effect.flatMap(Console.log),
    ),
).pipe(Command.withDescription("Let someone sign in to the admin panel, with their ID"));

export const cards = Command.make(
  "cards",
  { nickname: Argument.String("nickname"), theme: Argument.String("theme") },
  ({ nickname, theme }) =>
    attempt(async () =>
      (await import("@sslo/server/scripts/give-cards")).giveCards(nickname, theme),
    ).pipe(Effect.flatMap(Console.log)),
).pipe(Command.withDescription("Give a player every card of a theme, to look at them in the game"));
