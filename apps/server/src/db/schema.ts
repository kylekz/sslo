import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  smallint,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Difficulty, Stars } from "../songs/scoring.ts";

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const expiresAt = timestamp({ withTimezone: true }).notNull();

/**
 * A game account. Paid and free amounts are kept apart because the client shows and spends them separately.
 * Every change to a balance goes through the Wallet service, which also writes the ledger.
 */
export const players = snakeCase.table(
  "players",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Null until the player finishes the nickname screen. */
    nickname: text(),
    language: smallint().notNull().default(1),
    diamondPaid: integer().notNull().default(0),
    diamondFree: integer().notNull().default(0),
    rhythmPointPaid: integer().notNull().default(0),
    rhythmPointFree: integer().notNull().default(0),
    headphonePaid: integer().notNull().default(0),
    headphoneFree: integer().notNull().default(0),
    /** Free headphones refill over time from this moment, up to a limit. */
    headphoneChargedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt,
  },
  (table) => [
    uniqueIndex("players_nickname_key").on(sql`lower(${table.nickname})`),
    check(
      "players_balances_not_negative",
      sql`least(${table.diamondPaid}, ${table.diamondFree}, ${table.rhythmPointPaid}, ${table.rhythmPointFree}, ${table.headphonePaid}, ${table.headphoneFree}) >= 0`,
    ),
  ],
);

/** The secret a guest's device keeps. Losing the device loses the account. */
export const guestLogins = snakeCase.table("guest_logins", {
  id: uuid().primaryKey(),
  secretHash: text().notNull(),
  playerId: integer().notNull().unique().references(() => players.id, { onDelete: "cascade" }),
});

/** A username and password. It gets a game account once the player picks a nickname. */
export const memberships = snakeCase.table(
  "memberships",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    username: text().notNull(),
    passwordHash: text().notNull(),
    email: text(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    playerId: integer().unique().references(() => players.id),
    createdAt,
  },
  (table) => [
    uniqueIndex("memberships_username_key").on(sql`lower(${table.username})`),
    // Only verified addresses are exclusive, so nobody can block an address they do not own
    uniqueIndex("memberships_email_key").on(sql`lower(${table.email})`).where(sql`${table.emailVerifiedAt} is not null`),
  ],
);

export const membershipTokenKind = pgEnum("membership_token_kind", ["access", "refresh", "password_reset"]);

export const membershipTokens = snakeCase.table(
  "membership_tokens",
  {
    tokenHash: text().primaryKey(),
    membershipId: integer().notNull().references(() => memberships.id, { onDelete: "cascade" }),
    kind: membershipTokenKind().notNull(),
    expiresAt,
  },
  (table) => [index().on(table.membershipId), index().on(table.expiresAt)],
);

/** The code last emailed to a player who is confirming an address. */
export const emailCodes = snakeCase.table("email_codes", {
  membershipId: integer().primaryKey().references(() => memberships.id, { onDelete: "cascade" }),
  codeHash: text().notNull(),
  attempts: smallint().notNull().default(0),
  expiresAt,
});

/** A logged-in device. A player can only have one that has not been replaced. */
export const sessions = snakeCase.table(
  "sessions",
  {
    tokenHash: text().primaryKey(),
    playerId: integer().notNull().references(() => players.id, { onDelete: "cascade" }),
    isReplaced: boolean().notNull().default(false),
    expiresAt,
  },
  (table) => [
    uniqueIndex("sessions_one_active_key").on(table.playerId).where(sql`not ${table.isReplaced}`),
    index().on(table.expiresAt),
  ],
);

export const currency = pgEnum("currency", ["diamond", "rhythm_point", "headphone"]);

/** Every change to a balance, so any amount can be explained or undone later. Rows are never changed. */
export const ledger = snakeCase.table(
  "ledger",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer().notNull().references(() => players.id, { onDelete: "cascade" }),
    currency: currency().notNull(),
    paidChange: integer().notNull(),
    freeChange: integer().notNull(),
    /** What caused it, such as song:42 or pack:3. */
    reason: text().notNull(),
    createdAt,
  },
  (table) => [index().on(table.playerId, table.id)],
);

/** A song someone started. The client only sends this ID with the result, so the rest has to be remembered. */
export const plays = snakeCase.table(
  "plays",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer().notNull().references(() => players.id, { onDelete: "cascade" }),
    songCode: integer().notNull(),
    difficulty: smallint().$type<Difficulty>().notNull(),
    isRehearsal: boolean().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    completedAt: timestamp({ withTimezone: true }),
    score: integer(),
    miss: smallint(),
    good: smallint(),
    perfect: smallint(),
    superPerfect: smallint(),
    maxCombo: smallint(),
  },
  (table) => [index().on(table.playerId, table.startedAt)],
);

/** The best stars a player ever got for a song. */
export const songStars = snakeCase.table(
  "song_stars",
  {
    playerId: integer().notNull().references(() => players.id, { onDelete: "cascade" }),
    songCode: integer().notNull(),
    difficulty: smallint().$type<Difficulty>().notNull(),
    stars: smallint().$type<Stars>().notNull(),
    isAllPerfect: boolean().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.songCode, table.difficulty] })],
);

/** A player's best score for a song in one month. The month is the number YYYYMM in Korean time. */
export const monthlyScores = snakeCase.table(
  "monthly_scores",
  {
    playerId: integer().notNull().references(() => players.id, { onDelete: "cascade" }),
    songCode: integer().notNull(),
    month: integer().notNull(),
    score: integer().notNull(),
    difficulty: smallint().$type<Difficulty>().notNull(),
    stars: smallint().$type<Stars>().notNull(),
    /** The cards used, as the client shows them next to the record. */
    cards: jsonb().$type<ReadonlyArray<{ readonly c: number; readonly g: number; readonly l: number }>>().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.songCode, table.month] }),
    index().on(table.songCode, table.month, table.score.desc()),
  ],
);
