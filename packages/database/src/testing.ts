import { temporaryDatabase } from "./temporary.ts";

const ADDRESS = process.env.DATABASE_URL ?? "postgres://sslo:sslo@127.0.0.1:5442/sslo";

/** One more, for tests that need several. */
export const anotherDatabase = () => temporaryDatabase(ADDRESS);

/** A real Postgres database that only this test file uses, so row locks and constraints behave as in production. */
export const DatabaseTest = anotherDatabase();
