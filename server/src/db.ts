import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const DATA = resolve(import.meta.dir, "../data");
mkdirSync(DATA, { recursive: true });

export const db = new Database(`${DATA}/sslo.sqlite`, { strict: true });

db.run(`
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    userId TEXT NOT NULL UNIQUE,
    secret TEXT NOT NULL,
    nickname TEXT UNIQUE,
    language INTEGER NOT NULL DEFAULT 1,
    createdAt INTEGER NOT NULL
  )
`);
db.run(`
  CREATE TABLE IF NOT EXISTS attendance (
    accountId INTEGER NOT NULL REFERENCES accounts (id),
    date TEXT NOT NULL,
    PRIMARY KEY (accountId, date)
  )
`);
