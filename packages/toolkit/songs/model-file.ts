import { fileURLToPath } from "node:url";

/** Where learn.ts keeps what it learned, for everything that generates charts. */
export const MODEL_FILE = fileURLToPath(import.meta.resolve("@sslo/beatmaps/model.json"));
