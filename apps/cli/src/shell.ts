import { Effect } from "effect";
import { CliError } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { join } from "node:path";

export const REPOSITORY = join(import.meta.dirname, "../../..");
/** Starts this command again, with settings that it may just have written. */
export const LAUNCHER = join(REPOSITORY, "apps/cli/bin/sslo");

/** Ends the command with a message instead of a stack trace. */
export const refuse = (userMessage: string) =>
  new CliError.UserError({ cause: userMessage, userMessage });

/** Runs a program in the root folder of the repository, as if it had been typed there. */
export const run = Effect.fn("run")(function* (program: string, args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(
    ChildProcess.make(program, args, {
      cwd: REPOSITORY,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  if (code !== 0) return yield* refuse(`${program} stopped with exit code ${code}`);
});

export const shell = (script: string, ...args: ReadonlyArray<string>) =>
  run("zsh", [join(REPOSITORY, "packages/toolkit", script), ...args]);

/** Scripts are only loaded when they are needed, because some of them pull in a whole app. */
export const attempt = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({
    try: work,
    catch: (cause) => refuse(cause instanceof Error ? cause.message : String(cause)),
  });
