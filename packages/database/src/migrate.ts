/** Brings a database up to date without starting the game server: bun run db:migrate */
import { BunServices } from "@effect/platform-bun";
import { Effect } from "effect";
import { Database } from "./Database.ts";

await Effect.runPromise(Database.migrate.pipe(Effect.provide([Database.layer, BunServices.layer])));
