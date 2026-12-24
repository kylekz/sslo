import type { GameCatalog } from "@sslo/content/catalog";
import type { Database } from "@sslo/database/Database";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Effect, FileSystem, PlatformError, Schema } from "effect";
import type { AppConfig } from "../AppConfig.ts";
import { calendars } from "./calendars.ts";
import { collectibles } from "./collectibles.ts";
import { collecting } from "./collectingEvents.ts";
import { missions } from "./missionEvents.ts";
import { daily } from "./regularMissions.ts";
import { passes } from "./starPasses.ts";
import { storeItems } from "./storeItems.ts";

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
  /**
   * Where publications have it. The ones from before this kind was added get what the original game had, because
   * players could use that all the time, and would lose it until the next publication.
   */
  readonly inCatalog?: ReadonlyArray<keyof GameCatalog>;
};

/** A kind comes after the ones it refers to. */
export const CONTENT_KINDS: ReadonlyArray<ContentKind> = [
  collectibles,
  storeItems,
  collecting,
  missions,
  daily,
  passes,
  calendars,
];

export const CONTENT_TABLES = CONTENT_KINDS.flatMap(({ tables }) => tables);
