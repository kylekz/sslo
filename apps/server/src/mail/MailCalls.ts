import { Effect, Schema } from "effect";
import { Rewards } from "../economy/Rewards.ts";
import { describeGift, mergeRewards } from "../economy/rewardView.ts";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Mailbox } from "./Mailbox.ts";

/** The client throws away rewards from the mailbox that have any other tag. */
const TAG = "takeAttachment";

/** Icons the client has for a message. */
const CARD_ICON = 0;
const GIFT_ICON = 3;

const inventoryFull = new GameError({
  code: GameCode.InventoryFull,
  reason: "no room for the cards",
});

export const mailCalls = [
  playerCall(
    "PostBox.getMessageList",
    [],
    Effect.fnUntraced(function* () {
      const messages = yield* (yield* Mailbox).list((yield* CurrentPlayer).id);
      return reply(
        messages.map(({ id, gift, subject, description, expiresAt }) => {
          const { item, quantity } = describeGift(gift);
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
            provideItemSub: null,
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
      const mailbox = yield* Mailbox;
      const { gift } = yield* mailbox.find(player.id, id);
      const reward = yield* (yield* Rewards)
        .deliver(player, TAG, gift, `mail:${id}`)
        .pipe(Effect.catchTag("NoRoom", () => Effect.fail(inventoryFull)));
      yield* mailbox.markTaken(id);
      return reply([reward]);
    }),
  ),

  /** Takes the oldest first, and leaves behind the cards that do not fit. */
  playerTransaction(
    "PostBox.takeAttachmentAll",
    [],
    Effect.fnUntraced(function* () {
      const player = yield* LockedPlayer;
      const mailbox = yield* Mailbox;
      const rewards = yield* Rewards;
      const messages = (yield* mailbox.list(player.id)).toReversed();
      const taken = yield* Effect.forEach(messages, ({ id, gift }) =>
        rewards.deliver(player, TAG, gift, `mail:${id}`).pipe(
          Effect.tap(() => mailbox.markTaken(id)),
          Effect.map((reward) => [reward]),
          Effect.catchTag("NoRoom", () => Effect.succeed([])),
        ),
      );
      if (messages.length > 0 && taken.flat().length === 0) return yield* inventoryFull;
      return reply(mergeRewards(taken.flat()));
    }),
  ),

  /** The client only offers this for messages without a reward. Ours all have one, so nothing is deleted. */
  playerCall("PostBox.delete", [Schema.Int], () => Effect.succeed(reply())),

  playerCall("PostBox.pullNoticeMessage", [], () =>
    Effect.succeed(reply({ simpleNotice: [], version: 0 })),
  ),
];
