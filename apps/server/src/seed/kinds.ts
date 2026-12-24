import type { Database } from "@sslo/database/Database";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Effect, FileSystem, PlatformError, Schema } from "effect";
import type { AppConfig } from "../AppConfig.ts";
import { collectibles } from "./collectibles.ts";
import { collecting } from "./collectingEvents.ts";
import { missions } from "./missionEvents.ts";
import { daily } from "./regularMissions.ts";
import { passes } from "./starPasses.ts";

/**
 * Content that the admin panel edits in tables of its own. A database gets each kind while its tables are empty, so one
 * that is added here also reaches servers that already run.
 */
export type ContentKind = {
  /** For the log. */
  readonly name: string;
  /** Each one comes after the tables it refers to. */
  readonly tables: ReadonlyArray<PgTable>;
  /** Fills them with what the original game had. What we changed or added is in custom/seed, not in the code. */
  readonly addOriginals: Effect.Effect<
    void,
    EffectDrizzleQueryError | PlatformError.PlatformError | Schema.SchemaError,
    AppConfig | Database | FileSystem.FileSystem
  >;
};

/** A kind comes after the ones it refers to. */
export const CONTENT_KINDS: ReadonlyArray<ContentKind> = [
  collectibles,
  collecting,
  missions,
  daily,
  passes,
];

export const CONTENT_TABLES = CONTENT_KINDS.flatMap(({ tables }) => tables);
