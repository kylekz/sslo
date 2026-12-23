import type { Admin } from "@sslo/auth/AdminSessions";
import type { GiftItems } from "@sslo/content/adminActions";
import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { ActivityLog } from "./activityLog.server";

export type GiftRequest = {
  /** Picked by the form, so a repeated request does not send it again. */
  readonly id: string;
  readonly items: GiftItems;
  readonly subject: string;
  readonly message: string;
  /** How long it waits in the mailbox. */
  readonly days: number;
};

export class NoSuchPlayer extends Schema.TaggedError<NoSuchPlayer>()("NoSuchPlayer", {}) {}

/** There are more or fewer players than the admin confirmed. */
export class PlayerCountChanged extends Schema.TaggedError<PlayerCountChanged>()(
  "PlayerCountChanged",
  { players: Schema.Int },
) {}

/** A message in the game's mailbox holds a single kind of thing. */
const giftsIn = (items: GiftItems): ReadonlyArray<Gift> => {
  const gifts: ReadonlyArray<Exclude<Gift, { kind: "cards" }>> = [
    { kind: "currency", currency: "diamond", quantity: items.diamonds },
    { kind: "currency", currency: "rhythm_point", quantity: items.rhythmPoints },
    { kind: "currency", currency: "headphone", quantity: items.headphones },
    { kind: "theme_changer", quantity: items.themeChangers },
  ];
  return gifts.filter(({ quantity }) => quantity > 0);
};

/** Everyone who finished signing up. */
const isPlaying = isNotNull(players.nickname);

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const log = yield* ActivityLog;

  const countPlayers = db.$count(players, isPlaying).pipe(Effect.orDie);

  /** Puts one message for each kind of thing into the mailbox of all matching players. */
  const deliver = Effect.fnUntraced(function* (
    { items, subject, message, days }: GiftRequest,
    to: typeof isPlaying,
  ) {
    const now = yield* DateTime.now;
    const createdAt = DateTime.formatIso(now);
    const expiresAt = DateTime.formatIso(DateTime.add(now, { days }));
    yield* Effect.forEach(giftsIn(items), (gift) =>
      db.execute(sql`
        insert into mail (player_id, gift, subject, description, created_at, expires_at)
        select ${players.id}, ${JSON.stringify(gift)}::jsonb, ${subject}, ${message},
          ${createdAt}::timestamptz, ${expiresAt}::timestamptz
        from ${players} where ${to}`),
    );
  }, Effect.orDie);

  const describe = ({ items, subject, message, days }: GiftRequest, count: number | null) =>
    ({ kind: "gift_sent", players: count, items, subject, message, days }) as const;

  const sendToPlayer = Effect.fn("Gifts.sendToPlayer")(
    (admin: Admin, playerId: number, request: GiftRequest) =>
      transaction(
        Effect.gen(function* () {
          const to = and(isPlaying, eq(players.id, playerId)) ?? isPlaying;
          const count = yield* db.$count(players, to).pipe(Effect.orDie);
          if (count === 0) return yield* new NoSuchPlayer();
          const isNew = yield* log.record(admin, describe(request, null), {
            id: request.id,
            playerId,
          });
          if (isNew) yield* deliver(request, to);
        }),
      ),
  );

  const sendToEveryone = Effect.fn("Gifts.sendToEveryone")(
    (admin: Admin, confirmed: number, request: GiftRequest) =>
      transaction(
        Effect.gen(function* () {
          const count = yield* countPlayers;
          if (count !== confirmed) return yield* new PlayerCountChanged({ players: count });
          const isNew = yield* log.record(admin, describe(request, count), { id: request.id });
          if (isNew) yield* deliver(request, isPlaying);
        }),
      ),
  );

  return { countPlayers, sendToPlayer, sendToEveryone };
});

/** Sends things to players' mailboxes. They arrive at once and cannot be taken back. */
export class Gifts extends Context.Service<Gifts, Effect.Success<typeof make>>()(
  "@sslo/admin/Gifts",
) {
  static readonly layer = Layer.effect(Gifts, make);
}
