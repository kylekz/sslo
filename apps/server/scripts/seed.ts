/** Fills a new database from the seeds, or saves what the panel made to the custom seed. */
import { BunServices } from "@effect/platform-bun";
import { Database } from "@sslo/database/Database";
import { temporaryDatabase } from "@sslo/database/temporary";
import { Config, Console, Effect, Layer } from "effect";
import { AppConfig, type Seed } from "../src/AppConfig.ts";
import { fillDatabase } from "../src/seed/fillDatabase.ts";
import { saveSeed } from "../src/seed/saveSeed.ts";

const Services = Layer.mergeAll(Database.layer, AppConfig.layer).pipe(
  Layer.provideMerge(BunServices.layer),
);

/** Whoever forgot to choose a sandbox should notice it here. */
const announce = Effect.gen(function* () {
  const address = yield* Config.URL("DATABASE_URL");
  yield* Console.error(`Database ${address.pathname.slice(1)} at ${address.host}`);
  return address;
});

export const fill = (seed: Seed): Promise<string> =>
  Effect.gen(function* () {
    yield* announce;
    yield* Database.migrate;
    const isFilled = yield* fillDatabase(seed);
    return isFilled
      ? `Filled it from the ${seed} seed`
      : "It has content already, which only the panel can change. Nothing was done";
  }).pipe(Effect.provide(Services), Effect.runPromise);

export const save = (): Promise<string> =>
  Effect.gen(function* () {
    const { href } = yield* announce;
    const tables = yield* saveSeed(temporaryDatabase(href));
    return ["Saved to custom/seed:", ...tables].join("\n  ");
  }).pipe(Effect.provide(Services), Effect.runPromise);
