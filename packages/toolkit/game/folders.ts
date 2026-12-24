import { join, resolve } from "node:path";

export const REPOSITORY = join(import.meta.dirname, "../../..");
/** The original games, and everything else that is not ours to publish. */
export const CONTENT = join(REPOSITORY, "content");
/** The tables as JSON and the other downloads of the original game, by their path on its CDN. */
export const DUMP = join(CONTENT, "dump");
/** The Android game, unpacked. */
export const APP = join(REPOSITORY, "work/app");
/** The tables and the games contain the address of the server, so two servers need a folder each. */
export const OUTPUT = resolve(REPOSITORY, process.env.GAME_FILES ?? "work");
