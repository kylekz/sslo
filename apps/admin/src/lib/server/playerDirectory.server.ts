import { Database } from "@sslo/database/Database";
import {
  cards,
  ledger,
  mail,
  memberships,
  players,
  plays,
  sessions,
  songStars,
} from "@sslo/database/schema";
import type { Difficulty } from "@sslo/database/types";
import {
  and,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { GameTables } from "./gameTables.server";

const RESULTS = 25;
const PAGE = 25;

/** Everyone starts with this much room for cards. */
const BASE_SLOTS = 200;

/** The largest ID Postgres can compare a player's with. */
const LARGEST_ID = 2_147_483_647;

/** Why a balance changed. Songs are looked up, and the rest is worded by the page. */
export type LedgerCause =
  | { readonly kind: "song"; readonly name: string; readonly difficulty: Difficulty }
  | { readonly kind: "other"; readonly name: string; readonly detail: string };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { songNames } = yield* GameTables;

  const lastLogin = db
    .select({
      playerId: sessions.playerId,
      at: sql<Date>`max(${sessions.createdAt})`.mapWith(sessions.createdAt).as("at"),
    })
    .from(sessions)
    .groupBy(sessions.playerId)
    .as("last_login");

  const matches = (text: string) => {
    const pattern = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
    const id = /^\d+$/.test(text) ? Number(text) : undefined;
    return or(
      ilike(players.nickname, pattern),
      ilike(memberships.username, pattern),
      id !== undefined && id <= LARGEST_ID ? eq(players.id, id) : undefined,
    );
  };

  /** Finds players by a part of their name or ID, or lists the ones who played last. */
  const search = Effect.fn("PlayerDirectory.search")(function* (text: string) {
    const rows = yield* db
      .select({
        id: players.id,
        nickname: players.nickname,
        username: memberships.username,
        diamonds: players.diamonds,
        rhythmPoints: players.rhythmPoints,
        createdAt: players.createdAt,
        lastLoginAt: lastLogin.at,
      })
      .from(players)
      .leftJoin(memberships, eq(memberships.playerId, players.id))
      .leftJoin(lastLogin, eq(lastLogin.playerId, players.id))
      .where(and(isNotNull(players.nickname), text === "" ? undefined : matches(text)))
      .orderBy(sql`${lastLogin.at} desc nulls last`, players.id)
      .limit(RESULTS + 1);
    return {
      players: rows.slice(0, RESULTS).map((row) => ({
        ...row,
        createdAt: row.createdAt.getTime(),
        lastLoginAt: row.lastLoginAt?.getTime() ?? null,
      })),
      hasMore: rows.length > RESULTS,
    };
  }, Effect.orDie);

  const find = Effect.fn("PlayerDirectory.find")(function* (id: number) {
    const [found] = yield* db
      .select({
        player: players,
        username: memberships.username,
        isEmailVerified: isNotNull(memberships.emailVerifiedAt),
        lastLoginAt: lastLogin.at,
      })
      .from(players)
      .leftJoin(memberships, eq(memberships.playerId, players.id))
      .leftJoin(lastLogin, eq(lastLogin.playerId, players.id))
      .where(eq(players.id, id));
    if (found === undefined) return undefined;
    const { player, username, isEmailVerified, lastLoginAt } = found;
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const waiting = and(eq(mail.playerId, id), isNull(mail.takenAt), gt(mail.expiresAt, now));
    const grades = yield* db
      .select({ grade: cards.grade, count: count() })
      .from(cards)
      .where(eq(cards.playerId, id))
      .groupBy(cards.grade)
      .orderBy(desc(cards.grade));
    return {
      id,
      nickname: player.nickname,
      username,
      isEmailVerified: isEmailVerified === true,
      createdAt: player.createdAt.getTime(),
      lastLoginAt: lastLoginAt?.getTime() ?? null,
      leagueClass: player.leagueClass,
      diamonds: player.diamonds,
      rhythmPoints: player.rhythmPoints,
      headphones: player.headphones,
      themeChangers: player.themeChangers,
      grades,
      cards: grades.reduce((sum, row) => sum + row.count, 0),
      cardSlots: BASE_SLOTS + player.cardSlotsBought,
      waitingMail: yield* db.$count(mail, waiting),
      songsCleared: yield* db.$count(songStars, eq(songStars.playerId, id)),
    };
  }, Effect.orDie);

  /** Every change to a player's balances, newest first, with what was left after it. */
  const history = Effect.fn("PlayerDirectory.history")(function* (
    playerId: number,
    before?: number,
  ) {
    const all = db
      .select({
        id: ledger.id,
        currency: ledger.currency,
        change: ledger.change,
        reason: ledger.reason,
        createdAt: ledger.createdAt,
        /** What was added after this change, which the balance of today still includes. */
        since: sql<number>`sum(${ledger.change}) over (
          partition by ${ledger.currency} order by ${ledger.id} desc
        ) - ${ledger.change}`
          .mapWith(Number)
          .as("since"),
      })
      .from(ledger)
      .where(eq(ledger.playerId, playerId))
      .as("history");
    const rows = yield* db
      .select()
      .from(all)
      .where(before === undefined ? undefined : lt(all.id, before))
      .orderBy(desc(all.id))
      .limit(PAGE + 1);
    const [player] = yield* db.select().from(players).where(eq(players.id, playerId));
    const shown = rows.slice(0, PAGE);

    const songIds = shown.flatMap(({ reason }) => {
      const [kind, id] = reason.split(":");
      return kind === "song" ? [Number(id)] : [];
    });
    const songs =
      songIds.length === 0 ? [] : yield* db.select().from(plays).where(inArray(plays.id, songIds));
    const songsById = new Map(songs.map((play) => [`${play.id}`, play]));

    const causeOf = (reason: string): LedgerCause => {
      const [name = "", detail = ""] = reason.split(/:(.*)/);
      const play = name === "song" ? songsById.get(detail) : undefined;
      return play === undefined
        ? { kind: "other", name, detail }
        : {
            kind: "song",
            name: songNames.get(play.songCode) ?? "Unknown song",
            difficulty: play.difficulty,
          };
    };
    const balance = {
      diamond: player?.diamonds ?? 0,
      rhythm_point: player?.rhythmPoints ?? 0,
      headphone: player?.headphones ?? 0,
    };
    return {
      entries: shown.map(({ id, currency, change, reason, createdAt, since }) => ({
        id,
        currency,
        change,
        left: balance[currency] - since,
        cause: causeOf(reason),
        createdAt: createdAt.getTime(),
      })),
      hasMore: rows.length > PAGE,
    };
  }, Effect.orDie);

  return { search, find, history };
});

/** Looks players up. Nothing here changes them. */
export class PlayerDirectory extends Context.Service<
  PlayerDirectory,
  Effect.Success<typeof make>
>()("@sslo/admin/PlayerDirectory") {
  static readonly layer = Layer.effect(PlayerDirectory, make);
}
