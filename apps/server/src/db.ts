import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

function open(): Database {
  if (process.env.NODE_ENV === "test") return new Database(":memory:", { strict: true });
  const directory = resolve(import.meta.dir, "../data");
  mkdirSync(directory, { recursive: true });
  return new Database(`${directory}/sslo.sqlite`, { strict: true });
}

export const db = open();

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
db.run(`
  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY,
    accountId INTEGER NOT NULL REFERENCES accounts (id),
    cardCode INTEGER NOT NULL,
    grade INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    energy INTEGER NOT NULL,
    score INTEGER NOT NULL,
    isEquipped INTEGER NOT NULL DEFAULT 0,
    isLocked INTEGER NOT NULL DEFAULT 0
  )
`);
db.run(`
  CREATE TABLE IF NOT EXISTS plays (
    id INTEGER PRIMARY KEY,
    accountId INTEGER NOT NULL REFERENCES accounts (id),
    musicCode INTEGER NOT NULL,
    difficulty INTEGER NOT NULL,
    startedAt INTEGER NOT NULL,
    completedAt INTEGER,
    score INTEGER,
    miss INTEGER,
    good INTEGER,
    perfect INTEGER,
    superPerfect INTEGER,
    maxCombo INTEGER
  )
`);
