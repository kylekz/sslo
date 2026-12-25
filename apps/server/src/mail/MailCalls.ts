import type { Gift } from "@sslo/database/types";
import { Effect, Schema } from "effect";
import { type CardChoice, Rewards } from "../economy/Rewards.ts";
import { describeGift, mergeRewards } from "../economy/rewardView.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  type Reply,
  reply,
} from "../game/GameCall.ts";
import { GameCode, refuse } from "../game/GameError.ts";
import { UntakenRewards } from "../passes/UntakenRewards.ts";
import { RecordRewards } from "../songs/RecordRewards.ts";
import { Mailbox } from "./Mailbox.ts";

/** The client throws away rewards from the mailbox that have any other tag. */
const TAG = "takeAttachment";

/** Icons the client has for a message. */
const CARD_ICON = 0;
const GIFT_ICON = 3;

/** Not an error, because whatever was drawn just now has to be kept. */
const inventoryFull: Reply = { ...reply(), code: GameCode.InventoryFull };

/** Opens a message. Cards that do not fit stay in it, but are decided from now on. */
const take = Effect.fnUntraced(function* (id: number, gift: Exclude<Gift, CardChoice>) {
  const player = yield* LockedPlayer;
  const mailbox = yield* Mailbox;
  const rewards = yield* Rewards;
  const drawn = yield* rewards.draw(player.id, gift, `mail:${id}`);
  return yield* rewards.deliver(player, TAG, drawn, `mail:${id}`).pipe(
    Effect.tap(() => mailbox.markTaken(id)),
    Effect.catchTag("NoRoom", () => Effect.as(mailbox.replaceGift(id, drawn), undefined)),
  );
});

export const mailCalls = [
  /** The game asks for it when a player logs in, and each time the lobby opens. */
  playerCall(
    "PostBox.getMessageList",
    [],
    Effect.fnUntraced(function* () {
      const { id: playerId } = yield* CurrentPlayer;
      yield* (yield* UntakenRewards).settle(playerId);
      yield* (yield* RecordRewards).settle(playerId);
      const messages = yield* (yield* Mailbox).list(playerId);
      return reply(
        messages.map(({ id, gift, subject, description, expiresAt }) => {
          const { item, quantity, detail } = describeGift(gift);
          return {
            objectID: id,
            provideItem: item,
            quantity,
            sender: null,
            type: gift.kind === "cards" ? CARD_ICON : GIFT_ICON,
            subject,
            description,
            status: 0,
            expiredAt: expiresAt.getTime(),
            provideItemSub: detail,
            /** Tells the client to show when the message expires. */
            isLimited: true,
          };
        }),
      );
    }),
  ),

  playerTransaction(
    "PostBox.takeAttachment",
    [Schema.Int],
    Effect.fnUntraced(function* ([id]) {
      const player = yield* LockedPlayer;
      const { gift } = yield* (yield* Mailbox).find(player.id, id);
      // The message stays until the player has picked a card, because the game lets them do that later. Without a reward
      // in the reply, the game opens the cards at once
      if (gift.kind === "card_choice")
        return yield* (yield* Rewards).offer(player, gift).pipe(
          Effect.as(reply([])),
          Effect.catchTag("NoRoom", () => Effect.succeed(inventoryFull)),
        );
      const taken = yield* take(id, gift);
      return taken === undefined ? inventoryFull : reply(taken);
    }),
  ),
  /** The card that the player picked, after `takeAttachment` offered some. */
  playerTransaction(
    "PostBox.takeAttachmentSelectItem",
    [Schema.Int, Schema.Int],
    Effect.fnUntraced(function* ([id, cardCode]) {
      const player = yield* LockedPlayer;
      const mailbox = yield* Mailbox;
      const { gift } = yield* mailbox.find(player.id, id);
      if (gift.kind !== "card_choice") return yield* refuse(`message ${id} offers no cards`);
      const picked = yield* (yield* Rewards)
        .pick(player, TAG, gift, cardCode)
        .pipe(Effect.catchTag("NoRoom", () => Effect.succeed(undefined)));
      if (picked === undefined) return inventoryFull;
      yield* mailbox.markTaken(id);
      return reply([picked]);
    }),
  ),

  /** Takes the oldest first, and leaves behind the cards that do not fit and the ones to choose from. */
  playerTransaction(
    "PostBox.takeAttachmentAll",
    [],
    Effect.fnUntraced(function* () {
      const messages = (yield* (yield* Mailbox).list((yield* LockedPlayer).id)).toReversed();
      const taken = yield* Effect.forEach(
        messages.flatMap(({ id, gift }) => (gift.kind === "card_choice" ? [] : [{ id, gift }])),
        ({ id, gift }) => take(id, gift),
      );
      const isFull = taken.length > 0 && taken.every((rewards) => rewards === undefined);
      return isFull
        ? inventoryFull
        : reply(mergeRewards(taken.flatMap((rewards) => rewards ?? [])));
    }),
  ),

  /** The client only offers this for messages without a reward. Ours all have one, so nothing is deleted. */
  playerCall("PostBox.delete", [Schema.Int], () => Effect.succeed(reply())),

  playerCall("PostBox.pullNoticeMessage", [], () =>
    Effect.succeed(reply({ simpleNotice: [], version: 0 })),
  ),
];
