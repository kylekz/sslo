import { Database } from "@sslo/database/Database";
import { contentRevisions, mail } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { and, desc, eq, exists, gt, isNull, lte, or, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { CurrentPlayer } from "../game/CurrentPlayer.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";

const KEPT_FOR = { days: 30 };

const SONG_REWARD = {
  subject: "Diamonds for playing",
  description: "Clear songs to earn more.",
};

/**
 * The client's own text for cards that did not fit. Text 1 says the same, but the client recognises a message by it:
 * the next time it shows cards, it says again that the inventory is full, even if there is room by then.
 */
const NO_ROOM_TEXT = "Locale@2";

export type Message = {
  readonly gift: Gift;
  /** Plain text, or Locale@ and the code of one of the client's own texts. Both have to use the same form. */
  readonly subject: string;
  readonly description: string;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  /** Leaves messages without telling the game, for when it is loading the mailbox anyway. */
  const add = Effect.fn("Mailbox.add")(function* (
    playerId: number,
    messages: ReadonlyArray<Message>,
  ) {
    const expiresAt = DateTime.toDateUtc(DateTime.addDuration(yield* DateTime.now, KEPT_FOR));
    yield* db
      .insert(mail)
      .values(messages.map((message) => ({ playerId, ...message, expiresAt })))
      .pipe(Effect.orDie);
  });

  const send = Effect.fn("Mailbox.send")(function* (playerId: number, message: Message) {
    yield* add(playerId, [message]);
    // Named after card packs, but the client shows it for any new message
    yield* push("sendCardPackInPostBox");
  });

  /** Keeps cards that did not fit, and lets the game say so once it has shown the other rewards. */
  const sendOverflow = Effect.fn("Mailbox.sendOverflow")(function* (playerId: number, gift: Gift) {
    yield* send(playerId, { gift, subject: NO_ROOM_TEXT, description: NO_ROOM_TEXT });
    yield* push("exceedMaxCardInventory");
  });

  /**
   * Diamonds for a song. The result screen can only hand out rhythm points, so they wait here, added to the ones from
   * earlier songs.
   */
  const addSongReward = Effect.fn("Mailbox.addSongReward")(function* (
    playerId: number,
    diamonds: number,
  ) {
    const now = yield* DateTime.now;
    const expiresAt = DateTime.toDateUtc(DateTime.addDuration(now, KEPT_FOR));
    const gift: Gift = { kind: "currency", currency: "diamond", quantity: diamonds };
    yield* db
      .insert(mail)
      .values({
        playerId,
        gift,
        ...SONG_REWARD,
        isSongReward: true,
        createdAt: DateTime.toDateUtc(now),
        expiresAt,
      })
      .onConflictDoUpdate({
        target: mail.playerId,
        targetWhere: sql`${mail.isSongReward} and ${mail.takenAt} is null`,
        set: {
          gift: sql`jsonb_set(${mail.gift}, '{quantity}', to_jsonb((${mail.gift}->>'quantity')::int + ${diamonds}::int))`,
          expiresAt,
        },
      })
      .pipe(Effect.orDie);
    yield* push("sendCardPackInPostBox");
  });

  const waiting = Effect.fnUntraced(function* (playerId: number) {
    const { loggedInAt } = yield* CurrentPlayer;
    const isDownloaded = db
      .select({ one: sql`1` })
      .from(contentRevisions)
      .where(
        and(
          eq(contentRevisions.id, mail.revisionId),
          lte(contentRevisions.publishedAt, loggedInAt),
        ),
      );
    return and(
      eq(mail.playerId, playerId),
      isNull(mail.takenAt),
      gt(mail.expiresAt, DateTime.toDateUtc(yield* DateTime.now)),
      // The game would not know what to show for a card it has never heard of
      or(isNull(mail.revisionId), exists(isDownloaded)),
    );
  });

  /** Newest first. */
  const list = Effect.fn("Mailbox.list")(function* (playerId: number) {
    return yield* db
      .select()
      .from(mail)
      .where(yield* waiting(playerId))
      .orderBy(desc(mail.id));
  }, Effect.orDie);

  const find = Effect.fn("Mailbox.find")(function* (playerId: number, id: number) {
    const [message] = yield* db
      .select()
      .from(mail)
      .where(and(yield* waiting(playerId), eq(mail.id, id)))
      .pipe(Effect.orDie);
    return (
      message ??
      (yield* new GameError({ code: GameCode.MessageGone, reason: `message ${id} is gone` }))
    );
  });

  /** Keeps the cards that were just drawn, for a player who has no room for them yet. */
  const replaceGift = Effect.fn("Mailbox.replaceGift")(function* (id: number, gift: Gift) {
    yield* db.update(mail).set({ gift }).where(eq(mail.id, id));
  }, Effect.orDie);

  const markTaken = Effect.fn("Mailbox.markTaken")(function* (id: number) {
    yield* db
      .update(mail)
      .set({ takenAt: DateTime.toDateUtc(yield* DateTime.now) })
      .where(eq(mail.id, id));
  }, Effect.orDie);

  return { add, send, sendOverflow, addSongReward, list, find, replaceGift, markTaken };
});

export class Mailbox extends Context.Service<Mailbox, Effect.Success<typeof make>>()(
  "@sslo/server/mail/Mailbox",
) {
  static readonly layer = Layer.effect(Mailbox, make);
}
