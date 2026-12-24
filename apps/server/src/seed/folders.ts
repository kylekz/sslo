import { Effect } from "effect";
import { join } from "node:path";
import { AppConfig } from "../AppConfig.ts";

/** Where the parts of the custom seed are. */
export const seedFolders = Effect.map(AppConfig, ({ contentRoot }) => ({
  /** What we changed and added, as one file for each table. */
  descriptions: join(contentRoot, "custom/seed"),
  /** Not those in custom/songs, because a song that is made again there may not be in the panel yet. */
  beatmaps: join(contentRoot, "custom/seed/beatmaps"),
  /** Pictures and music. The only part that is not in git. */
  media: join(contentRoot, "content/seed"),
}));
