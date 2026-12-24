import type { Prize } from "@sslo/content/prizes";
import { type Selector, SELECTORS } from "@sslo/content/selectors";
import { DUPLICATE_DIAMONDS } from "@sslo/content/storeItems";
import { players } from "@sslo/database/schema";
import type { Gift, NewCard } from "@sslo/database/types";
import { sql } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { CardPacks } from "../cards/CardPacks.ts";
import { Cards } from "../cards/Cards.ts";
import { POWER_UP_CARDS } from "../cards/grades.ts";
import { LiveContent } from "../content/LiveContent.ts";
import type { CurrentPlayer } from "../game/CurrentPlayer.ts";
import { refuse } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";
import { Mailbox, type Message } from "../mail/Mailbox.ts";
import { did } from "../missions/deeds.ts";
import { type Player, Players } from "../players/Players.ts";
import { type Collectible, Collectibles } from "../profile/Collectibles.ts";
import {
  cardsItem,
  choiceView,
  describeGift,
  mergeRewards,
  RewardItem,
  type RewardView,
  rewardView,
} from "./rewardView.ts";
import { Wallet } from "./Wallet.ts";

/** The client's own text for cards that did not fit. It also recognises the message by this subject. */
const NO_ROOM_TEXT = "Locale@1";

export class NoRoom extends Schema.TaggedError<NoRoom>()("NoRoom", {}) {}

type DrawnCards = Extract<Gift, { kind: "cards" }>;
/** The player picks one of several cards, which only works from the mailbox. */
export type CardChoice = Extract<Gift, { kind: "card_choice" }>;
/** What chance has nothing to do with any more. */
type Drawn = Exclude<Gift, CardChoice | { kind: "single_cards" | "pack" | "power_ups" | "box" }>;

/**
 * How the game hears about things that it can own once: the number of the reward, and the message that names the ones
 * the player already had. The spelling is its own.
 */
const COLLECTIBLES = {
  background: {
    item: RewardItem.Background,
    view: ({ code }: Collectible) => ({ bgCode: code }),
    duplicatePush: "duplidateBg",
    duplicateDiamonds: DUPLICATE_DIAMONDS.background,
  },
  profile_picture: {
    item: RewardItem.ProfilePictures,
    view: ({ playerId, code, createdAt }: Collectible) => ({
      objectID: code,
      owner: playerId,
      profileCode: code,
      createdAt: createdAt.getTime(),
    }),
    duplicatePush: "duplidateProfile",
    duplicateDiamonds: DUPLICATE_DIAMONDS.profilePicture,
  },
} as const;

/** The client shows these diamonds together with what they are for. */
const DUPLICATE_TAG = "duplicateItemReward";

const make = Effect.gen(function* () {
  const accounts = yield* Players;
  const cards = yield* Cards;
  const packs = yield* CardPacks;
  const live = yield* LiveContent;
  const wallet = yield* Wallet;
  const mailbox = yield* Mailbox;
  const collectibles = yield* Collectibles;

  /** Decides everything about a gift that is up to chance. */
  const draw = Effect.fn("Rewards.draw")(function* (
    playerId: number,
    gift: Exclude<Gift, CardChoice>,
    reason: string,
  ): Effect.fn.Return<Drawn, never, CurrentPlayer> {
    const { item } = describeGift(gift);
    const drawn = (contents: ReadonlyArray<NewCard>): DrawnCards => ({
      kind: "cards",
      item,
      cards: contents,
    });
    switch (gift.kind) {
      case "single_cards":
        return drawn(yield* packs.drawSingles(playerId, gift, reason));
      case "pack":
        return drawn(yield* packs.open(playerId, gift.pack, gift.size, reason, gift.pool));
      case "power_ups": {
        const card = POWER_UP_CARDS[gift.percent];
        return drawn(Array.from({ length: gift.quantity }, () => card));
      }
      case "box":
        return yield* draw(playerId, yield* packs.openBox(playerId, gift.options, reason), reason);
      default:
        return gift;
    }
  });

  /** Adds things the player can own once, and pays diamonds for the ones they already have. */
  const collect = Effect.fnUntraced(function* (
    playerId: number,
    tag: string,
    kind: keyof typeof COLLECTIBLES,
    codes: ReadonlyArray<number>,
    reason: string,
  ) {
    const { item, view, duplicatePush, duplicateDiamonds } = COLLECTIBLES[kind];
    const added = yield* collectibles.add(playerId, kind, codes);
    const views: Array<RewardView> = [];
    if (added.length > 0)
      views.push(
        // A set of pictures counts as one. The game opens a popup for each, and would look for more sets
        rewardView(
          tag,
          item,
          1,
          added.map((owned) => view(owned)),
        ),
      );
    const duplicates = codes.filter((code) => !added.some((owned) => owned.code === code));
    if (duplicates.length > 0) {
      const diamonds = duplicates.length * duplicateDiamonds;
      yield* wallet.grant(playerId, "diamond", diamonds, reason);
      yield* push(duplicatePush, ...duplicates);
      views.push(rewardView(DUPLICATE_TAG, RewardItem.Diamonds, diamonds));
    }
    return views;
  });

  /** Adds a gift to what the player owns. Only cards can fail, when there is no room for all of them. */
  const deliver = Effect.fn("Rewards.deliver")(function* (
    player: Player,
    tag: string,
    gift: Drawn,
    reason: string,
  ) {
    const { item, quantity } = describeGift(gift);
    switch (gift.kind) {
      case "currency":
        yield* wallet.grant(player.id, gift.currency, gift.quantity, reason);
        return [rewardView(tag, item, quantity)];
      case "theme_changer":
        yield* accounts.update(player.id, {
          themeChangers: sql`${players.themeChangers} + ${gift.quantity}`,
        });
        return [rewardView(tag, item, quantity)];
      case "background":
        return yield* collect(player.id, tag, "background", [gift.code], reason);
      case "profile_set": {
        const { profileSets } = (yield* live.atLogin).catalog;
        const set = profileSets.find(({ code }) => code === gift.code);
        if (set === undefined) return yield* Effect.die(`there is no set ${gift.code}`);
        const codes = set.pictures.map(({ code }) => code);
        return yield* collect(player.id, tag, "profile_picture", codes, reason);
      }
      case "cards": {
        if (!(yield* cards.hasRoom(player, quantity))) return yield* new NoRoom();
        const created = yield* cards.create(player.id, gift.cards);
        yield* did({ kind: "cards_received", cards: created, isUpgrade: false });
        return [rewardView(tag, item, quantity, created.map(cards.view))];
      }
    }
  });

  const findSelector = Effect.fnUntraced(function* ({ selector }: CardChoice) {
    return SELECTORS.get(selector) ?? (yield* Effect.die(`there is no choice ${selector}`));
  });

  const choiceMessage = Effect.fnUntraced(function* (choice: CardChoice) {
    const { name, description } = yield* findSelector(choice);
    return {
      gift: choice,
      subject: `Locale@${name}`,
      description: `Locale@${description}`,
    } satisfies Message;
  });

  /** Leaves rewards in the mailbox as they are. Their cards are drawn when the player takes them. */
  const leave = Effect.fn("Rewards.leave")(function* (
    playerId: number,
    prizes: ReadonlyArray<Prize>,
    wordsFor: (prize: Prize) => Omit<Message, "gift">,
  ) {
    const messages = yield* Effect.forEach(prizes, (prize): Effect.Effect<Message> =>
      prize.kind === "card_choice"
        ? choiceMessage(prize)
        : Effect.succeed({ gift: prize, ...wordsFor(prize) }),
    );
    yield* mailbox.add(playerId, messages);
  });

  const cardsFor = ({ pool, isPrism }: Selector) =>
    Effect.map(live.cardsIn(pool), (all) =>
      isPrism ? all.filter(({ code }) => cards.isPrism(code)) : all,
    );

  /**
   * Gives everything a reward promises. Cards that do not fit wait in the mailbox instead, and so do choices between
   * cards, because the game can only open those from a message.
   */
  const give = Effect.fn("Rewards.give")(function* (
    player: Player,
    tag: string,
    prizes: ReadonlyArray<Prize>,
    reason: string,
  ) {
    const given = yield* Effect.forEach(
      prizes,
      Effect.fnUntraced(function* (prize) {
        if (prize.kind === "card_choice") {
          yield* mailbox.send(player.id, yield* choiceMessage(prize));
          return [choiceView(tag, prize.selector)];
        }
        const gift = yield* draw(player.id, prize, reason);
        return yield* deliver(player, tag, gift, reason).pipe(
          Effect.catchTag("NoRoom", () =>
            mailbox
              .send(player.id, { gift, subject: NO_ROOM_TEXT, description: NO_ROOM_TEXT })
              .pipe(Effect.andThen(push("exceedMaxCardInventory")), Effect.as([])),
          ),
        );
      }),
    );
    return mergeRewards(given.flat());
  });

  /** Opens the list of cards in the game. The choice itself comes with another call. */
  const offer = Effect.fn("Rewards.offer")(function* (player: Player, choice: CardChoice) {
    const selector = yield* findSelector(choice);
    // Already here, because the game closes without a word when a picked card is refused
    if (!(yield* cards.hasRoom(player, 1))) return yield* new NoRoom();
    // Read from a text inside the message. Lists that are null do not narrow the choice down
    const list = {
      grade: selector.grade,
      groupList: null,
      themeList: null,
      cardList: (yield* cardsFor(selector)).map(({ code }) => `${code}`),
      artist: null,
      /** Without this, the game leaves limited cards out. */
      groupLimited: true,
      itemCode: choice.selector,
    };
    yield* push("eventSelectCard", JSON.stringify(list));
  });

  /** Gives the card that the player picked. */
  const pick = Effect.fn("Rewards.pick")(function* (
    player: Player,
    tag: string,
    choice: CardChoice,
    cardCode: number,
  ) {
    const selector = yield* findSelector(choice);
    if (!(yield* cardsFor(selector)).some(({ code }) => code === cardCode))
      return yield* refuse(`card ${cardCode} was not offered`);
    if (!(yield* cards.hasRoom(player, 1))) return yield* new NoRoom();
    const created = yield* cards.create(player.id, [{ cardCode, grade: selector.grade, level: 1 }]);
    yield* did({ kind: "cards_received", cards: created, isUpgrade: false });
    return rewardView(tag, cardsItem(selector), 1, created.map(cards.view));
  });

  return { draw, deliver, give, leave, offer, pick };
});

/** Gives players what missions, attendance, gifts and other rewards promise. */
export class Rewards extends Context.Service<Rewards, Effect.Success<typeof make>>()(
  "@sslo/server/economy/Rewards",
) {
  static readonly layer = Layer.effect(Rewards, make);
}
