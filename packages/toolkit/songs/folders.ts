import { join } from "node:path";

const REPOSITORY = join(import.meta.dirname, "../../..");

/** All songs we made, with a folder for each. */
export const OUR_SONGS = join(REPOSITORY, "custom/songs");
/** The beatmaps, which are ours, and what they were made for. */
export const beatmapsOf = (name: string): string => join(OUR_SONGS, name);
/** The music, which git ignores. */
export const musicOf = (name: string): string => join(REPOSITORY, "content/songs", name);
