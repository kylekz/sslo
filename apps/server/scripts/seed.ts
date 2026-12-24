/**
 * Fills a new database from the seed that somebody chose: bun scripts/seed.ts custom. Without a choice, it only brings a
 * database up to date that has content, and refuses a new one. `sslo up` and `sslo sandbox` run it before the server.
 */
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Database } from "@sslo/database/Database";
import { Console, Effect, Layer } from "effect";
import { Argument, CliError, Command } from "effect/cli";
import { AppConfig } from "../src/AppConfig.ts";
import { fillDatabase } from "../src/seed/fillDatabase.ts";

const seed = Command.make(
  "seed",
  { choice: Argument.Literals("seed", ["custom", "retail"]).pipe(Argument.withDefault(undefined)) },
  Effect.fn(
    function* ({ choice }) {
      yield* Database.migrate;
      const filled = yield* fillDatabase(choice);
      yield* Console.log(`This database has the ${filled.seed} seed`);
    },
    Effect.catchTag("SeedError", ({ message }) =>
      Effect.fail(new CliError.UserError({ cause: message, userMessage: message })),
    ),
  ),
).pipe(Command.withDescription("Fill a new database"));

Command.run(seed, { version: "1.0.0" }).pipe(
  Effect.provide(
    Layer.mergeAll(Database.layer, AppConfig.layer).pipe(Layer.provideMerge(BunServices.layer)),
  ),
  BunRuntime.runMain,
);
