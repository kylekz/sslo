import { Database } from "@sslo/database/Database";
import { players } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { eq, sql } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { CardPacks } from "../cards/CardPacks.ts";
import { Cards } from "../cards/Cards.ts";
import { push } from "../game/Pushes.ts";
import { Mailbox } from "../mail/Mailbox.ts";
import type { Player } from "../players/Players.ts";
import type { Prize } from "./gifts.ts";
import { describeGift, mergeRewards, RewardItem, rewardView } from "./rewardView.ts";
import { Wallet } from "./Wallet.ts";

/** The client's own text for cards that did not fit. It also recognises the message by this subject. */
const NO_ROOM_TEXT = "Locale@1";

export class NoRoom extends Schema.TaggedError<NoRoom>()("NoRoom", {}) {}

const packItem = ({ pack, quantity }: Extract<Prize, { kind: "pack" }>): number => {
  if (pack === "normal") return RewardItem.NormalPack;
  if (pack === "prism") return RewardItem.PrismPack;
  return quantity > 5 ? RewardItem.PremiumPack10 : RewardItem.PremiumPack5;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const cards = yield* Cards;
  const packs = yield* CardPacks;
  const wallet = yield* Wallet;
  const mailbox = yield* Mailbox;

  const draw = Effect.fnUntraced(function* (playerId: number, prize: Prize, reason: string) {
    switch (prize.kind) {
      case "currency":
      case "theme_changer":
        return prize;
      case "single_cards": {
        const drawn = yield* packs.drawGrade(playerId, prize.grade, prize.quantity, reason);
        return { kind: "cards", item: RewardItem.SingleCards, cards: drawn } satisfies Gift;
      }
      case "pack": {
        const drawn = yield* packs.open(playerId, prize.pack, prize.quantity, reason);
        return { kind: "cards", item: packItem(prize), cards: drawn } satisfies Gift;
      }
    }
  });

  /** Adds a gift to what the player owns. Only cards can fail, when there is no room for all of them. */
  const deliver = Effect.fn("Rewards.deliver")(function* (
    player: Player,
    tag: string,
    gift: Gift,
    reason: string,
  ) {
    const { item, quantity } = describeGift(gift);
    switch (gift.kind) {
      case "currency":
        yield* wallet.grant(player.id, gift.currency, gift.quantity, reason);
        return rewardView(tag, item, quantity);
      case "theme_changer":
        yield* db
          .update(players)
          .set({ themeChangers: sql`${players.themeChangers} + ${gift.quantity}` })
          .where(eq(players.id, player.id))
          .pipe(Effect.orDie);
        return rewardView(tag, item, quantity);
      case "cards": {
        if (!(yield* cards.hasRoom(player, quantity))) return yield* new NoRoom();
        return rewardView(
          tag,
          item,
          quantity,
          (yield* cards.create(player.id, gift.cards)).map(cards.view),
        );
      }
    }
  });

  /** Gives everything a reward promises. Cards that do not fit wait in the mailbox instead. */
  const give = Effect.fn("Rewards.give")(function* (
    player: Player,
    tag: string,
    prizes: ReadonlyArray<Prize>,
    reason: string,
  ) {
    const given = yield* Effect.forEach(prizes, (prize) =>
      Effect.flatMap(draw(player.id, prize, reason), (gift) =>
        Effect.catchTag(
          Effect.map(deliver(player, tag, gift, reason), (view) => [view]),
          "NoRoom",
          () =>
            mailbox
              .send(player.id, { gift, subject: NO_ROOM_TEXT, description: NO_ROOM_TEXT })
              .pipe(Effect.andThen(push("exceedMaxCardInventory")), Effect.as([])),
        ),
      ),
    );
    return mergeRewards(given.flat());
  });

  return { deliver, give };
});

export class Rewards extends Context.Service<Rewards, Effect.Success<typeof make>>()(
  "@sslo/server/economy/Rewards",
) {
  static readonly layer = Layer.effect(Rewards, make);
}
