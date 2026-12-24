/** Saves what the panel made to the custom seed, for new databases. */
import { BunServices } from "@effect/platform-bun";
import { Database } from "@sslo/database/Database";
import { temporaryDatabase } from "@sslo/database/temporary";
import { Config, Console, Effect, Layer } from "effect";
import { AppConfig } from "../src/AppConfig.ts";
import { saveSeed } from "../src/seed/saveSeed.ts";

const Services = Layer.mergeAll(Database.layer, AppConfig.layer).pipe(
  Layer.provideMerge(BunServices.layer),
);

export const save = (): Promise<string> =>
  Effect.gen(function* () {
    const { host, href, pathname } = yield* Config.URL("DATABASE_URL");
    // Whoever forgot to choose a sandbox should notice it here
    yield* Console.error(`Database ${pathname.slice(1)} at ${host}`);
    const tables = yield* saveSeed(temporaryDatabase(href));
    return ["Saved to custom/seed:", ...tables].join("\n  ");
  }).pipe(Effect.provide(Services), Effect.runPromise);
