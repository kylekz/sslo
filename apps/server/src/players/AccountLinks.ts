import { Database, isUniqueViolation } from "@sslo/database/Database";
import { guestLogins, memberships, players } from "@sslo/database/schema";
import { and, eq, isNull } from "drizzle-orm";
import { Context, Effect, Layer, Option } from "effect";
import { GameCode, GameError } from "../game/GameError.ts";
import type { Membership } from "../identity/Memberships.ts";
import { Mailbox, type Message } from "../mail/Mailbox.ts";
import { type Player, Players } from "./Players.ts";

/** The amount is part of a picture the game shows to guests. */
const MEMBER_GIFT: Message = {
  gift: { kind: "currency", currency: "diamond", quantity: 50 },
  subject: "Sign-up gift",
  description: "Thank you for signing up with an ID.",
};

/**
 * Turns guests into members and back. The device only saves its new login after the reply arrives, so the old login
 * has to keep working until the new one is used. Otherwise a lost reply would lose the whole account.
 */
const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const accounts = yield* Players;
  const mailbox = yield* Mailbox;

  const unlink = (playerId: number) =>
    db
      .update(memberships)
      .set({ playerId: null })
      .where(eq(memberships.playerId, playerId))
      .pipe(Effect.orDie);

  const endsMembership = Effect.fnUntraced(function* (playerId: number) {
    const [guest] = yield* db
      .select()
      .from(guestLogins)
      .where(eq(guestLogins.playerId, playerId))
      .pipe(Effect.orDie);
    return guest?.endsMembership === true;
  });

  const link = Effect.fn("AccountLinks.link")(function* (player: Player, member: Membership) {
    if (member.playerId === player.id) return;
    const refused = new GameError({
      code: GameCode.AlreadyLinked,
      reason: "the player or the member is already linked",
    });
    if (member.playerId !== null || member.emailVerifiedAt === null) return yield* refused;
    // The player disconnected another ID a moment ago
    if (yield* endsMembership(player.id)) {
      yield* unlink(player.id);
      yield* db
        .update(guestLogins)
        .set({ endsMembership: false })
        .where(eq(guestLogins.playerId, player.id))
        .pipe(Effect.orDie);
    }
    // Two requests at once must not both succeed, so this only takes a member that is still free
    const linked = yield* db
      .update(memberships)
      .set({ playerId: player.id })
      .where(and(eq(memberships.id, member.id), isNull(memberships.playerId)))
      .returning()
      .pipe(
        Effect.catchIf(isUniqueViolation, () => Effect.fail(refused)),
        Effect.catchTag("EffectDrizzleQueryError", Effect.die),
      );
    if (linked.length === 0) return yield* refused;
    if (player.hasMemberGift) return;
    yield* db
      .update(players)
      .set({ hasMemberGift: true })
      .where(eq(players.id, player.id))
      .pipe(Effect.orDie);
    yield* mailbox.send(player.id, MEMBER_GIFT);
  });

  /**
   * Gives the player a new guest login. The link itself only ends when that login is used. A guest login works for
   * good, so the session is not enough to get one: the device also has to be signed in as the linked member.
   */
  const disconnect = Effect.fn("AccountLinks.disconnect")(function* (
    player: Player,
    member: Option.Option<Membership>,
  ) {
    if (!Option.exists(member, ({ playerId }) => playerId === player.id)) {
      return yield* new GameError({
        code: GameCode.NotDisconnected,
        reason: "the account service token does not belong to the player's member",
      });
    }
    return yield* accounts.replaceGuestLogin(player.id, true);
  });

  /**
   * A member logs in, so the device has saved that login and any guest login is out of date. The link is checked again
   * because it could have ended while this login waited for its turn.
   */
  const memberLoggedIn = Effect.fn("AccountLinks.memberLoggedIn")(function* (
    player: Player,
    memberId: number,
  ) {
    const [member] = yield* db
      .select()
      .from(memberships)
      .where(eq(memberships.id, memberId))
      .pipe(Effect.orDie);
    if (member?.playerId !== player.id) {
      return yield* new GameError({
        code: GameCode.PlayerNotNamed,
        reason: "the member was disconnected",
      });
    }
    yield* db.delete(guestLogins).where(eq(guestLogins.playerId, player.id)).pipe(Effect.orDie);
  });

  /** A guest logs in. If they were disconnecting an ID, its link ends now. */
  const guestLoggedIn = Effect.fn("AccountLinks.guestLoggedIn")(function* (
    player: Player,
    guestId: string,
    secret: string,
  ) {
    yield* accounts.findGuest(guestId, secret);
    if (!(yield* endsMembership(player.id))) return;
    yield* unlink(player.id);
    yield* db
      .update(guestLogins)
      .set({ endsMembership: false })
      .where(eq(guestLogins.playerId, player.id))
      .pipe(Effect.orDie);
  });

  /** Deletes everything the player owns. The client asks for the nickname first, and shows this code if it is wrong. */
  const leave = Effect.fn("AccountLinks.leave")(function* (
    player: Player,
    guestId: string,
    secret: string,
  ) {
    const wrong = new GameError({
      code: GameCode.WrongAccount,
      reason: "the guest login does not fit the player",
    });
    const owner = yield* accounts.findGuest(guestId, secret).pipe(Effect.mapError(() => wrong));
    if (owner.id !== player.id) return yield* wrong;
    yield* db.delete(players).where(eq(players.id, player.id)).pipe(Effect.orDie);
  });

  return { link, disconnect, memberLoggedIn, guestLoggedIn, leave };
});

export class AccountLinks extends Context.Service<AccountLinks, Effect.Success<typeof make>>()(
  "@sslo/server/players/AccountLinks",
) {
  static readonly layer = Layer.effect(AccountLinks, make);
}
