import type { AdminAction } from "@sslo/content/adminActions";
import type { CalendarDay } from "@sslo/content/calendars";
import type { GameCatalog } from "@sslo/content/catalog";
import type { GameContent } from "@sslo/content/GameContent";
import {
  type EventGoal,
  FIRST_NEW_MISSION,
  type MissionLink,
  type PassGoal,
  type RegularGoal,
} from "@sslo/content/missions";
import type { NewsLink } from "@sslo/content/news";
import type { BoxOption, Prize } from "@sslo/content/prizes";
import {
  type Bundle,
  FIRST_BUNDLE,
  type Handwriting,
  type Price,
  type Voice,
  type WallpaperAccess,
} from "@sslo/content/storeItems";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  bytea,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  smallint,
  snakeCase,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Deck, Difficulty, Gift, Grade, RollDetail, Stars } from "./types.ts";

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const expiresAt = timestamp({ withTimezone: true }).notNull();

/** A game account. Every change to a balance goes through the Wallet service, which also writes the ledger. */
export const players = snakeCase.table(
  "players",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Null until the player finishes the nickname screen. */
    nickname: text(),
    language: smallint().notNull().default(1),
    diamonds: integer().notNull().default(0),
    rhythmPoints: integer().notNull().default(0),
    headphones: integer().notNull().default(0),
    /** Room for cards beyond what everyone has. */
    cardSlotsBought: integer().notNull().default(0),
    themeChangers: integer().notNull().default(0),
    /** The leader of the last song played. */
    leaderCardId: integer().references((): AnyPgColumn => cards.id, { onDelete: "set null" }),
    /** The card shown on the profile, which cannot be sold or used up. */
    favoriteCardId: integer().references((): AnyPgColumn => cards.id, { onDelete: "set null" }),
    favoriteTheme: integer(),
    favoriteBackground: integer(),
    profilePicture: integer(),
    profileColorTop: text(),
    profileColorBottom: text(),
    statusMessage: text(),
    /** Lobby backgrounds shown one after another. */
    equippedBackgrounds: integer().array().notNull().default([]),
    equippedArtistPack: integer(),
    /** The game promises diamonds for signing up with an ID, once. */
    hasMemberGift: boolean().notNull().default(false),
    /** The weekly league the player is in, from 0 for Bronze I to 8 for Gold III. */
    leagueClass: smallint().notNull().default(0),
    /** The next card book achievements to claim. The client numbers the ones for themes from 1000. */
    nextCardAchievement: integer().notNull().default(0),
    nextThemeAchievement: integer().notNull().default(1000),
    /** Free headphones refill over time from this moment, up to a limit. */
    headphoneChargedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Tells who returns after a long time. */
    lastLoginAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt,
  },
  (table) => [
    uniqueIndex("players_nickname_key").on(sql`lower(${table.nickname})`),
    // Player search looks for the start of a name, which the index above cannot help with
    index("players_nickname_search").on(sql`lower(${table.nickname}) text_pattern_ops`),
    // Deleting a card looks for players who show it
    index().on(table.leaderCardId),
    index().on(table.favoriteCardId),
    check(
      "players_balances_not_negative",
      sql`least(${table.diamonds}, ${table.rhythmPoints}, ${table.headphones}, ${table.themeChangers}) >= 0`,
    ),
  ],
);

/** The secret a guest's device keeps. Losing the device loses the account. */
export const guestLogins = snakeCase.table("guest_logins", {
  id: uuid().primaryKey(),
  secretHash: text().notNull(),
  playerId: integer()
    .notNull()
    .unique()
    .references(() => players.id, { onDelete: "cascade" }),
  /** Set while a member is becoming a guest again. The first use of this login ends the membership's link. */
  endsMembership: boolean().notNull().default(false),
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
    playerId: integer()
      .unique()
      .references(() => players.id, { onDelete: "set null" }),
    /** Lets this member sign in to the admin panel. Only `sslo admin` changes it. */
    isAdmin: boolean().notNull().default(false),
    createdAt,
  },
  (table) => [
    uniqueIndex("memberships_username_key").on(sql`lower(${table.username})`),
    // Only verified addresses are exclusive, so nobody can block an address they do not own
    uniqueIndex("memberships_email_key")
      .on(sql`lower(${table.email})`)
      .where(sql`${table.emailVerifiedAt} is not null`),
  ],
);

export const membershipTokenKind = pgEnum("membership_token_kind", [
  "access",
  "refresh",
  "password_reset",
]);

export const membershipTokens = snakeCase.table(
  "membership_tokens",
  {
    tokenHash: text().primaryKey(),
    membershipId: integer()
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    kind: membershipTokenKind().notNull(),
    expiresAt,
  },
  (table) => [index().on(table.membershipId), index().on(table.expiresAt)],
);

/** A browser signed in to the admin panel. These are separate from logins to the game. */
export const adminSessions = snakeCase.table(
  "admin_sessions",
  {
    tokenHash: text().primaryKey(),
    membershipId: integer()
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    createdAt,
    expiresAt,
  },
  (table) => [index().on(table.membershipId), index().on(table.expiresAt)],
);

/** The code last emailed to a player who is confirming an address. */
export const emailCodes = snakeCase.table("email_codes", {
  membershipId: integer()
    .primaryKey()
    .references(() => memberships.id, { onDelete: "cascade" }),
  codeHash: text().notNull(),
  expiresAt,
});

/** A logged-in device. A player can only have one that has not been replaced. */
export const sessions = snakeCase.table(
  "sessions",
  {
    tokenHash: text().primaryKey(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    isReplaced: boolean().notNull().default(false),
    createdAt,
    expiresAt,
  },
  (table) => [
    uniqueIndex("sessions_one_active_key")
      .on(table.playerId)
      .where(sql`not ${table.isReplaced}`),
    index().on(table.playerId),
    index().on(table.expiresAt),
  ],
);

export const currency = pgEnum("currency", ["diamond", "rhythm_point", "headphone"]);

/** Every change to a balance, so any amount can be explained or undone later. Rows are never changed. */
export const ledger = snakeCase.table(
  "ledger",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    currency: currency().notNull(),
    change: integer().notNull(),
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
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    songCode: integer().notNull(),
    /** The group whose cards play the song. League scores count the best song of each group. */
    groupCode: integer().notNull(),
    difficulty: smallint().$type<Difficulty>().notNull(),
    isRehearsal: boolean().notNull(),
    /** The cards that were equipped when the song started. */
    deck: jsonb().$type<Deck>().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    completedAt: timestamp({ withTimezone: true }),
    score: integer(),
    miss: smallint(),
    good: smallint(),
    perfect: smallint(),
    superPerfect: smallint(),
    maxCombo: smallint(),
    rhythmPoints: integer().notNull().default(0),
    leagueBonus: integer().notNull().default(0),
    diamonds: integer().notNull().default(0),
    /** How many items of a collecting event it brought. */
    eventItems: smallint().notNull().default(0),
    /** Why a result was not believed. Such plays earn nothing and never count. */
    rejection: text(),
  },
  (table) => [index().on(table.playerId, table.completedAt)],
);

/** What a player has of a collecting event. Each run on the schedule gets new rows. */
export const collectingProgress = snakeCase.table(
  "collecting_progress",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** The ID of the run in GameContent. */
    runId: integer().notNull(),
    /** The collected items that are left. */
    items: integer().notNull().default(0),
    normalOpenedAt: timestamp({ withTimezone: true }),
    premiumOpenedAt: timestamp({ withTimezone: true }),
    /** How many premium boxes were opened on the Korean day of the last one. */
    premiumOpened: smallint().notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.runId] }),
    check("collecting_progress_items_not_negative", sql`${table.items} >= 0`),
  ],
);

/** How far a player is in a star pass. Each run on the schedule gets new rows. */
export const passProgress = snakeCase.table(
  "pass_progress",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** The ID of the run in GameContent. */
    runId: integer().notNull(),
    /** The level follows from them. */
    points: integer().notNull().default(0),
    /** When the player bought the premium pass. */
    premiumAt: timestamp({ withTimezone: true }),
    /** When the rewards that the player did not take went to the mailbox. Null as long as there can be some. */
    settledAt: timestamp({ withTimezone: true }),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.runId] }),
    check("pass_progress_points_not_negative", sql`${table.points} >= 0`),
  ],
);

/** The rewards of levels that a player took. */
export const passRewards = snakeCase.table(
  "pass_rewards",
  {
    playerId: integer().notNull(),
    runId: integer().notNull(),
    /** Counted from 1, like in the game. */
    level: smallint().notNull(),
    isPremium: boolean().notNull(),
    createdAt,
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.runId, table.level, table.isPremium] }),
    foreignKey({
      columns: [table.playerId, table.runId],
      foreignColumns: [passProgress.playerId, passProgress.runId],
    }).onDelete("cascade"),
  ],
);

/** The best stars a player ever got for a song. */
export const songStars = snakeCase.table(
  "song_stars",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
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
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    songCode: integer().notNull(),
    month: integer().notNull(),
    score: integer().notNull(),
    difficulty: smallint().$type<Difficulty>().notNull(),
    stars: smallint().$type<Stars>().notNull(),
    deck: jsonb().$type<Deck>().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.playerId, table.songCode, table.month] }),
    index().on(table.songCode, table.month, table.score.desc()),
  ],
);

export const recordKind = pgEnum("record_kind", ["month", "season"]);

/** The months and the seasons of world records that a player got the reward for. */
export const recordRewards = snakeCase.table(
  "record_rewards",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: recordKind().notNull(),
    /** The month as the number YYYYMM, or the number of the season. */
    period: integer().notNull(),
    createdAt,
  },
  (table) => [primaryKey({ columns: [table.playerId, table.kind, table.period] })],
);

/** Cards players own. Several copies of the same card are separate rows with their own grade and level. */
export const cards = snakeCase.table(
  "cards",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    cardCode: integer().notNull(),
    /** 0 to 4 for C, B, A, S and R. */
    grade: smallint().$type<Grade>().notNull(),
    level: smallint().notNull(),
    energy: smallint().notNull(),
    score: smallint().notNull(),
    isEquipped: boolean().notNull().default(false),
    isLocked: boolean().notNull().default(false),
    createdAt,
  },
  (table) => [index().on(table.playerId)],
);

export const favoriteKind = pgEnum("favorite_kind", ["song", "group", "book_group"]);

export const favorites = snakeCase.table(
  "favorites",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: favoriteKind().notNull(),
    code: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.kind, table.code] })],
);

/** The best grade a player has ever owned of each card. Selling a card does not remove it. */
export const cardBook = snakeCase.table(
  "card_book",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    cardCode: integer().notNull(),
    grade: smallint().$type<Grade>().notNull(),
    createdAt,
  },
  (table) => [primaryKey({ columns: [table.playerId, table.cardCode] })],
);

/** Every random result with the odds it was drawn at, to answer complaints and to tune the odds. */
export const rolls = snakeCase.table(
  "rolls",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** Such as pack:3 or upgrade:120. */
    subject: text().notNull(),
    detail: jsonb().$type<RollDetail>().notNull(),
    createdAt,
  },
  (table) => [index().on(table.playerId, table.id)],
);

/** Rewards and messages waiting in a player's mailbox. */
export const mail = snakeCase.table(
  "mail",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** Cards that had no room are decided already, so waiting cannot change which ones they are. */
    gift: jsonb().$type<Gift>().notNull(),
    /** Plain text, or Locale@ and the code of one of the client's own texts. */
    subject: text().notNull(),
    description: text().notNull(),
    /** Holds the diamonds for songs, which are added up in one message until the player takes it. */
    isSongReward: boolean().notNull().default(false),
    /** The publication that has what is inside. The player only sees the message after downloading it. */
    revisionId: integer().references(() => contentRevisions.id),
    takenAt: timestamp({ withTimezone: true }),
    createdAt,
    expiresAt,
  },
  (table) => [
    index().on(table.playerId),
    index().on(table.expiresAt),
    index().on(table.revisionId),
    uniqueIndex("mail_one_song_reward_key")
      .on(table.playerId)
      .where(sql`${table.isSongReward} and ${table.takenAt} is null`),
  ],
);

/**
 * Progress in missions. Daily and weekly ones get new rows in each period, and those of an event or a star pass in each
 * run of it. The daily missions of a pass come back every week, so they need both. The game knows a row by its ID.
 */
export const missionProgress = snakeCase.table(
  "mission_progress",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** Daily and weekly missions, those of events and those of passes count their numbers for themselves. */
    missionCode: integer().notNull(),
    /** The Korean date the mission's day or week started on. */
    period: date(),
    /** The ID of the run in GameContent. */
    runId: integer(),
    progress: integer().notNull().default(0),
    /** The songs, cards or days that were counted, for missions that count each one once. */
    counted: integer().array().notNull().default([]),
    claimedAt: timestamp({ withTimezone: true }),
    createdAt,
  },
  (table) => [
    unique("mission_progress_key")
      .on(table.playerId, table.period, table.runId, table.missionCode)
      .nullsNotDistinct(),
    check("mission_progress_has_owner", sql`num_nonnulls(${table.period}, ${table.runId}) > 0`),
  ],
);

/** The Korean dates a player collected the attendance reward on. */
export const attendance = snakeCase.table(
  "attendance",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    day: date().notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.day] })],
);

/** Bonuses paid for attending several days in a row. Each one pays once a month. */
export const attendanceBonuses = snakeCase.table(
  "attendance_bonuses",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    month: integer().notNull(),
    streak: smallint().notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.month, table.streak] })],
);

/**
 * The Korean dates on which a player was there for an attendance calendar. Each one opens the next gift, so there are
 * never more than the calendar has days.
 */
export const calendarAttendance = snakeCase.table(
  "calendar_attendance",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    /** The ID of the run in GameContent, or null for the calendar that new players get. */
    runId: integer(),
    day: date().notNull(),
    /** Which day of the calendar it opened, counted from 1. */
    number: smallint().notNull(),
    /** When the player took what this day gives. */
    takenAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    unique("calendar_attendance_day_key")
      .on(table.playerId, table.runId, table.day)
      .nullsNotDistinct(),
    unique("calendar_attendance_number_key")
      .on(table.playerId, table.runId, table.number)
      .nullsNotDistinct(),
  ],
);

/** The times that a player returned after being away for long, with how many of the gifts for it they took. */
export const comebacks = snakeCase.table(
  "comebacks",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    returnedAt: timestamp({ withTimezone: true }).notNull(),
    gifts: smallint().notNull().default(0),
    /** The Korean date of the last one, because there is one a day. */
    lastGiftOn: date(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.returnedAt] })],
);

/** How long a player kept the game open on one Korean date. */
export const playTime = snakeCase.table(
  "play_time",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    day: date().notNull(),
    /** The longest this player can have been here that day counts from this moment. */
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** The longest reward they reached. The client forgets it when the game closes. */
    reached: smallint().notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.day] })],
);

/** Rewards collected for keeping the game open on one Korean date. */
export const playTimeRewards = snakeCase.table(
  "play_time_rewards",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    day: date().notNull(),
    reward: smallint().notNull(),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.day, table.reward] })],
);

/** Up to 20 players of the same class who compete for a week. */
export const leagueGroups = snakeCase.table(
  "league_groups",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** The Korean date of the Monday the week started on. */
    week: date().notNull(),
    leagueClass: smallint().notNull(),
  },
  (table) => [index().on(table.week, table.leagueClass)],
);

export const leagueMembers = snakeCase.table(
  "league_members",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    week: date().notNull(),
    groupId: integer()
      .notNull()
      .references(() => leagueGroups.id, { onDelete: "cascade" }),
    rewardedAt: timestamp({ withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.playerId, table.week] }), index().on(table.groupId)],
);

export const collectibleKind = pgEnum("collectible_kind", [
  "artist_pack",
  "background",
  "profile_picture",
]);

/** Things a player owns at most once. */
export const collectibles = snakeCase.table(
  "collectibles",
  {
    playerId: integer()
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    kind: collectibleKind().notNull(),
    code: integer().notNull(),
    createdAt,
  },
  (table) => [primaryKey({ columns: [table.playerId, table.kind, table.code] })],
);

/**
 * What the admin panel published. The newest one is live, and rows are never changed, except to add what the original
 * game had of a new kind of content. The first one is the original game, which the server adds itself.
 */
export const contentRevisions = snakeCase.table(
  "content_revisions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    content: jsonb().$type<GameContent>().notNull(),
    /** Everything players could collect at that time. */
    catalog: jsonb().$type<GameCatalog>().notNull(),
    publishedBy: integer().references(() => memberships.id, { onDelete: "set null" }),
    publishedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.publishedAt), index().on(table.publishedBy)],
);

/** What the next publication would contain. All admins work on the same one. */
export const contentDraft = snakeCase.table(
  "content_draft",
  {
    id: smallint().primaryKey().default(1),
    content: jsonb().$type<GameContent>().notNull(),
    /** Goes up with every change, so nobody publishes something they have not seen. */
    version: integer().notNull().default(1),
  },
  (table) => [check("content_draft_only_one", sql`${table.id} = 1`)],
);

/** Everything admins did, for the activity page. Rows are never changed. */
export const adminActions = snakeCase.table(
  "admin_actions",
  {
    /** The panel picks the ID of a gift, so sending the same form twice cannot give it twice. */
    id: uuid().primaryKey(),
    adminId: integer().references(() => memberships.id, { onDelete: "set null" }),
    action: jsonb().$type<AdminAction>().notNull(),
    /** The player it was about, if it was about one. */
    playerId: integer().references(() => players.id, { onDelete: "set null" }),
    createdAt,
  },
  (table) => [
    index().on(table.createdAt),
    index().on(table.adminId),
    index().on(table.playerId, table.createdAt),
  ],
);

export const seed = pgEnum("seed", ["retail", "custom"]);

/**
 * What this database was filled from when it was new: only the original game, or also everything we made. Content that a
 * later version adds comes from the same seed.
 */
export const databaseSeed = snakeCase.table(
  "database_seed",
  { id: smallint().primaryKey().default(1), seed: seed().notNull() },
  (table) => [check("database_seed_only_one", sql`${table.id} = 1`)],
);

/**
 * The tables from here on are what players can collect, and events, as the admin panel edits them. A new database gets
 * their rows from the seeds, see apps/server/src/seed. Players only see changes after the next publication, which keeps
 * its own copy of everything.
 */
export const artists = snakeCase.table("artists", {
  code: integer().primaryKey().generatedByDefaultAsIdentity(),
  name: text().notNull(),
  birthday: date(),
  debutedOn: date(),
  debutAlbum: text(),
  /** What a new place in a group starts with. Paths of pictures below the CDN address, like in all tables below. */
  lettering: text().notNull(),
  portrait: text().notNull(),
  smallPlaceholder: text().notNull(),
  largePlaceholder: text().notNull(),
});

/** Artists whose cards are played together. Each album of LOONA is a group of its own. */
export const groups = snakeCase.table("groups", {
  /** The number the game knows it by, like in all tables below. */
  code: integer().primaryKey(),
  name: text().notNull(),
  emblem: text().notNull(),
  cover: text().notNull(),
  background: text().notNull(),
  /** How its songs look in the list. All three are null as long as the ones in the game's files are used. */
  albumPicture: text(),
  albumColour: text(),
  albumTextColour: text(),
});

/** An artist's place in one group. */
export const groupMembers = snakeCase.table(
  "group_members",
  {
    code: integer().primaryKey(),
    groupCode: integer()
      .notNull()
      .references(() => groups.code, { onDelete: "cascade" }),
    artistCode: integer()
      .notNull()
      .references(() => artists.code),
    /** The place in the group, counted from 0. */
    position: smallint().notNull(),
    lettering: text().notNull(),
    portrait: text().notNull(),
    smallPlaceholder: text().notNull(),
    largePlaceholder: text().notNull(),
  },
  (table) => [index().on(table.groupCode), index().on(table.artistCode)],
);

/** Which group's cards play a song. The game's files have everything else, unless there is a row in song_details. */
export const songs = snakeCase.table(
  "songs",
  {
    code: integer().primaryKey(),
    name: text().notNull(),
    groupCode: integer()
      .notNull()
      .references(() => groups.code),
    /** Hidden songs stay in the game, because players have records for them. */
    isHidden: boolean().notNull().default(false),
  },
  (table) => [index().on(table.groupCode)],
);

/** Songs from the admin panel, and songs of the original game that got a new recording there. */
export const songDetails = snakeCase.table("song_details", {
  songCode: integer()
    .primaryKey()
    .references(() => songs.code, { onDelete: "cascade" }),
  trackNumber: smallint().notNull(),
  releasedOn: date().notNull(),
  /** The game's own number for it. */
  genre: smallint().notNull(),
  /** Paths below the CDN address, like those of pictures. */
  audio: text().notNull(),
  preview: text().notNull(),
  easy: text().notNull(),
  normal: text().notNull(),
  hard: text().notNull(),
  /** Counted from the charts. */
  seconds: doublePrecision().notNull(),
  easyNotes: smallint().notNull(),
  normalNotes: smallint().notNull(),
  hardNotes: smallint().notNull(),
});

/** Borders of cards, with one picture for each grade. */
export const cardEdges = snakeCase.table("card_edges", {
  code: smallint().primaryKey(),
  name: text().notNull(),
  gradeC: text().notNull(),
  gradeB: text().notNull(),
  gradeA: text().notNull(),
  gradeS: text().notNull(),
  gradeR: text().notNull(),
});

/** Themes that come out together, known by the code of their first theme. */
export const themeReleases = snakeCase.table("theme_releases", {
  id: integer().primaryKey(),
  /** Limited cards are only in limited packs, and all others in every pack. */
  isLimited: boolean().notNull(),
  /** The game's old offers for a pack of ten and a single card, which have the right pictures and texts. */
  tenOffer: integer(),
  oneOffer: integer(),
  /** Pictures for the shop, for releases without old offers. The panel draws them while publishing. */
  tenPicture: text(),
  onePicture: text(),
  backdrop: text(),
  /** Whether the next publication brings it to players. */
  isReleased: boolean().notNull().default(false),
  /** When players could first get it. Nobody knows for the regular themes of the original game. */
  releasedAt: timestamp({ withTimezone: true }),
  createdAt,
});

export const themes = snakeCase.table(
  "themes",
  {
    code: integer().primaryKey(),
    releaseId: integer()
      .notNull()
      .references(() => themeReleases.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** Whose cards these are. A card only counts in songs of its group. */
    groupCode: integer()
      .notNull()
      .references(() => groups.code),
    edgesCode: smallint()
      .notNull()
      .references(() => cardEdges.code),
    /** The name as white lettering, which the game puts on cards. */
    smallName: text().notNull(),
    largeName: text().notNull(),
  },
  (table) => [
    index().on(table.releaseId),
    index().on(table.groupCode),
    index().on(table.edgesCode),
  ],
);

/** A picture of one member that players can collect. The cards they own are in the table cards. */
export const cardDesigns = snakeCase.table(
  "card_designs",
  {
    code: integer().primaryKey(),
    themeCode: integer()
      .notNull()
      .references(() => themes.code, { onDelete: "cascade" }),
    memberCode: integer()
      .notNull()
      .references(() => groupMembers.code, { onDelete: "cascade" }),
    isPrism: boolean().notNull(),
    /** Whether an admin chose the picture of a prism card. The others are drawn from the normal card, and follow it. */
    isOwnPicture: boolean().notNull().default(false),
    smallPicture: text().notNull(),
    largePicture: text().notNull(),
  },
  (table) => [
    uniqueIndex().on(table.themeCode, table.memberCode, table.isPrism),
    index().on(table.memberCode),
  ],
);

/**
 * Events in which players collect an item in songs and open boxes with it. When they run is on the schedule, which is
 * part of GameContent.
 */
export const collectingEvents = snakeCase.table("collecting_events", {
  code: integer().primaryKey(),
  /** Texts are in English, and in Korean if somebody translated them. */
  name: text().notNull(),
  koreanName: text(),
  item: text().notNull(),
  koreanItem: text(),
  description: text().notNull(),
  koreanDescription: text(),
  help: text().notNull(),
  koreanHelp: text(),
  itemPicture: text().notNull(),
  background: text().notNull(),
  /** The first event of the original game has none, because there was no list of events yet. */
  banner: text(),
  /** In collected items. */
  normalPrice: integer().notNull(),
  normalContents: jsonb().$type<ReadonlyArray<BoxOption>>().notNull(),
  premiumPrice: integer().notNull(),
  premiumDiamonds: integer().notNull(),
  /** The wait for a free one. */
  premiumHours: smallint().notNull(),
  premiumPerDay: smallint().notNull(),
  premiumContents: jsonb().$type<ReadonlyArray<BoxOption>>().notNull(),
});

/**
 * Events with missions, in tabs. Like collecting events, they have no dates here. Their numbers and those of their
 * missions are only ours, because each run gets numbers of its own in the game.
 */
export const missionEvents = snakeCase.table("mission_events", {
  code: integer().primaryKey(),
  name: text().notNull(),
  koreanName: text(),
  help: text().notNull(),
  koreanHelp: text(),
  banner: text().notNull(),
  footer: text().notNull(),
  backdrop: text().notNull(),
  footerTitle: text().notNull(),
  koreanFooterTitle: text(),
});

export const missionTabs = snakeCase.table(
  "mission_tabs",
  {
    eventCode: integer()
      .notNull()
      .references(() => missionEvents.code, { onDelete: "cascade" }),
    /** Counted from 1, like in the game. */
    position: smallint().notNull(),
    title: text().notNull(),
    koreanTitle: text(),
    description: text().notNull(),
    koreanDescription: text(),
    background: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventCode, table.position] })],
);

export const eventMissions = snakeCase.table(
  "event_missions",
  {
    /** Postgres never gives a number twice, so nobody's progress ends up with another mission. */
    code: integer().primaryKey().generatedByDefaultAsIdentity({ startWith: FIRST_NEW_MISSION }),
    eventCode: integer().notNull(),
    tab: smallint().notNull(),
    /** The place in the tab. */
    position: smallint().notNull(),
    title: text().notNull(),
    koreanTitle: text(),
    text: text().notNull(),
    koreanText: text(),
    goal: jsonb().$type<EventGoal>().notNull(),
    reward: jsonb().$type<Prize>().notNull(),
    link: jsonb().$type<MissionLink>(),
  },
  (table) => [
    foreignKey({
      columns: [table.eventCode, table.tab],
      foreignColumns: [missionTabs.eventCode, missionTabs.position],
    }).onDelete("cascade"),
    index().on(table.eventCode, table.tab),
  ],
);

/** Star passes. Like events, they have no dates here, and their numbers are only ours. */
export const starPasses = snakeCase.table("star_passes", {
  code: integer().primaryKey(),
  name: text().notNull(),
  koreanName: text(),
  help: text().notNull(),
  koreanHelp: text(),
  banner: text().notNull(),
  /** Shows the best reward. */
  preview: text().notNull(),
  /** Next to the premium pass in the shop. The passes of the original game have none that fits. */
  shopPicture: text(),
  /** Both in diamonds. */
  levelPrice: integer().notNull(),
  premiumPrice: integer().notNull(),
});

export const passLevels = snakeCase.table(
  "pass_levels",
  {
    passCode: integer()
      .notNull()
      .references(() => starPasses.code, { onDelete: "cascade" }),
    /** Counted from 1. */
    level: smallint().notNull(),
    /** What it takes from here to the next level. */
    points: integer().notNull(),
    free: jsonb().$type<Prize>(),
    premium: jsonb().$type<Prize>().notNull(),
    /** Shows the premium reward, for the best ones. */
    preview: text(),
  },
  (table) => [primaryKey({ columns: [table.passCode, table.level] })],
);

export const passMissions = snakeCase.table(
  "pass_missions",
  {
    /** Never given twice, like those of events. */
    code: integer().primaryKey().generatedByDefaultAsIdentity({ startWith: FIRST_NEW_MISSION }),
    passCode: integer()
      .notNull()
      .references(() => starPasses.code, { onDelete: "cascade" }),
    /** The day it comes back on, from 0 for Sunday, or the week of the pass that it starts in, from 1. */
    weekday: smallint(),
    week: smallint(),
    /** The place among those of the same day or week. */
    position: smallint().notNull(),
    title: text().notNull(),
    koreanTitle: text(),
    text: text().notNull(),
    koreanText: text(),
    goal: jsonb().$type<PassGoal>().notNull(),
    points: integer().notNull(),
    link: jsonb().$type<MissionLink>(),
  },
  (table) => [
    index().on(table.passCode),
    check("pass_missions_one_time", sql`num_nonnulls(${table.weekday}, ${table.week}) = 1`),
  ],
);

/** Gifts for coming back every day of an event. Like the other events, they have no dates here. */
export const attendanceCalendars = snakeCase.table("attendance_calendars", {
  code: integer().primaryKey(),
  name: text().notNull(),
  koreanName: text(),
  description: text().notNull(),
  koreanDescription: text(),
  help: text().notNull(),
  koreanHelp: text(),
});

export const calendarDays = snakeCase.table(
  "calendar_days",
  {
    calendarCode: integer()
      .notNull()
      .references(() => attendanceCalendars.code, { onDelete: "cascade" }),
    /** Counted from 1. */
    day: smallint().notNull(),
    gifts: jsonb().$type<CalendarDay>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.calendarCode, table.day] })],
);

export const missionPeriod = pgEnum("mission_period", ["daily", "weekly"]);
export const missionUse = pgEnum("mission_use", ["always", "pool", "never"]);

/** Daily and weekly missions. The numbers are those in the game, and are never given twice either. */
export const regularMissions = snakeCase.table("regular_missions", {
  code: smallint().primaryKey().generatedByDefaultAsIdentity({ startWith: FIRST_NEW_MISSION }),
  period: missionPeriod().notNull(),
  /** The place in the list of its period. */
  position: smallint().notNull(),
  /** Whether it is always there, one of those that the server picks from, or not in the game. */
  use: missionUse().notNull(),
  title: text().notNull(),
  koreanTitle: text(),
  text: text().notNull(),
  koreanText: text(),
  goal: jsonb().$type<RegularGoal>().notNull(),
  reward: jsonb().$type<Prize>().notNull(),
  link: jsonb().$type<MissionLink>(),
});

/** Pictures behind the lobby. */
export const wallpapers = snakeCase.table(
  "wallpapers",
  {
    /** The game stores it in 16 bits. */
    code: smallint().primaryKey(),
    name: text().notNull(),
    /** The album that the shop lists it under. */
    groupCode: integer()
      .notNull()
      .references(() => groups.code),
    smallPicture: text().notNull(),
    largePicture: text().notNull(),
    /** How players get it, with its price if it is for sale. */
    access: jsonb().$type<WallpaperAccess>().notNull(),
  },
  (table) => [index().on(table.groupCode)],
);

/** Profile pictures that players only get together. The ones that everyone has are only in the game's files. */
export const profileSets = snakeCase.table(
  "profile_sets",
  {
    code: integer().primaryKey(),
    name: text().notNull(),
    groupCode: integer()
      .notNull()
      .references(() => groups.code),
  },
  (table) => [index().on(table.groupCode)],
);

export const profilePictures = snakeCase.table(
  "profile_pictures",
  {
    code: integer().primaryKey(),
    setCode: integer()
      .notNull()
      .references(() => profileSets.code, { onDelete: "cascade" }),
    memberCode: integer()
      .notNull()
      .references(() => groupMembers.code, { onDelete: "cascade" }),
    picture: text().notNull(),
  },
  (table) => [uniqueIndex().on(table.setCode, table.memberCode), index().on(table.memberCode)],
);

/** The voice and the handwriting of one artist. */
export const artistPacks = snakeCase.table(
  "artist_packs",
  {
    /** The game stores it in 16 bits. */
    code: smallint().primaryKey(),
    name: text().notNull(),
    artistCode: integer()
      .notNull()
      .references(() => artists.code),
    /** In diamonds. */
    price: integer().notNull(),
    isOnSale: boolean().notNull(),
    /** In the list of packs, and in the window about this one. */
    picture: text().notNull(),
    detailPicture: text().notNull(),
    handwriting: jsonb().$type<Handwriting>().notNull(),
    voice: jsonb().$type<Voice>().notNull(),
  },
  (table) => [index().on(table.artistCode)],
);

/** Offers in the shop with wallpapers and profile pictures. */
export const bundles = snakeCase.table("bundles", {
  /** Never given twice, because players can buy each number once. */
  code: smallint().primaryKey().generatedByDefaultAsIdentity({ startWith: FIRST_BUNDLE }),
  name: text().notNull(),
  koreanName: text(),
  text: text().notNull(),
  koreanText: text(),
  picture: text().notNull(),
  price: jsonb().$type<Price>().notNull(),
  contents: jsonb().$type<Bundle["contents"]>().notNull(),
  /** Minutes in Korean time, such as 2026-12-25T14:00, like those of events. */
  startsAt: text().notNull(),
  endsAt: text().notNull(),
});

export const newsLanguage = pgEnum("news_language", ["all", "korean", "others"]);

/** Banners in the lobby. */
export const news = snakeCase.table(
  "news",
  {
    /** Never given twice, because the game keeps the pictures under it. */
    code: integer().primaryKey().generatedByDefaultAsIdentity(),
    /** The place in the lobby. */
    position: integer().notNull(),
    /** Only for the panel. */
    name: text().notNull(),
    picture: text().notNull(),
    /** For banners that lead to an event. */
    eventPicture: text(),
    language: newsLanguage().notNull(),
    link: jsonb().$type<NewsLink>().notNull(),
    /** Minutes in Korean time. Both are null for a banner that is there as long as the event it leads to. */
    startsAt: text(),
    endsAt: text(),
  },
  (table) => [
    check("news_dates_together", sql`num_nonnulls(${table.startsAt}, ${table.endsAt}) in (0, 2)`),
  ],
);

/**
 * Pictures uploaded in the admin panel. The path /custom/<name>.png below the CDN address leads here, and every other
 * path is a file of the original game. The name is a hash of the content, so a picture never changes. None are deleted,
 * because earlier publications still show them.
 */
export const pictures = snakeCase.table("pictures", {
  name: text().primaryKey(),
  png: bytea().notNull(),
  createdAt,
});

/**
 * Audio and charts uploaded in the admin panel, below /custom/ like pictures. The name is a hash of the content with
 * the ending .ogg or .seq, so nothing changes under the same name. None are deleted, for the same reason.
 */
export const songFiles = snakeCase.table("song_files", {
  name: text().primaryKey(),
  content: bytea().notNull(),
  createdAt,
});
