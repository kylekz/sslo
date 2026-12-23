import { Database } from "@sslo/database/Database";
import { mail } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { GameCode, GameError } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";

const KEPT_FOR = { days: 30 };

export type Message = {
  readonly gift: Gift;
  /** Plain text, or Locale@ and the code of one of the client's own texts. Both have to use the same form. */
  readonly subject: string;
  readonly description: string;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;

  const send = Effect.fn("Mailbox.send")(function* (playerId: number, message: Message) {
    const expiresAt = DateTime.toDateUtc(DateTime.addDuration(yield* DateTime.now, KEPT_FOR));
    yield* db
      .insert(mail)
      .values({ playerId, ...message, expiresAt })
      .pipe(Effect.orDie);
    // Named after card packs, but the client shows it for any new message
    yield* push("sendCardPackInPostBox");
  });

  const waiting = Effect.fnUntraced(function* (playerId: number) {
    return and(
      eq(mail.playerId, playerId),
      isNull(mail.takenAt),
      gt(mail.expiresAt, DateTime.toDateUtc(yield* DateTime.now)),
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

  const markTaken = Effect.fn("Mailbox.markTaken")(function* (id: number) {
    yield* db
      .update(mail)
      .set({ takenAt: DateTime.toDateUtc(yield* DateTime.now) })
      .where(eq(mail.id, id));
  }, Effect.orDie);

  return { send, list, find, markTaken };
});

export class Mailbox extends Context.Service<Mailbox, Effect.Success<typeof make>>()(
  "@sslo/server/mail/Mailbox",
) {
  static readonly layer = Layer.effect(Mailbox, make);
}
