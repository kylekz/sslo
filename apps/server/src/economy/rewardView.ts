import { GRADE_LETTERS } from "@sslo/content/catalog";
import type { CardPool, PackKind, PackSize } from "@sslo/content/prizes";
import { SELECTORS } from "@sslo/content/selectors";
import type { Gift } from "@sslo/database/types";
import type { Json } from "../json.ts";

/** The client's numbers for the things a reward can hold. */
export const RewardItem = {
  NormalPack: 0,
  SingleCards: 2,
  Diamonds: 9,
  RhythmPoints: 10,
  Headphones: 11,
  ThemeChanger: 14,
  PowerUpCards: 15,
  ProfilePictures: 27,
  RandomBox: 28,
  Background: 56,
  /** Points for the star pass. */
  PassPoints: 60,
  PrismPack: 64,
  PrismCards: 68,
  ArtistPack: 83,
  LimitedCards: 84,
  CardChoice: 95,
} as const;

const CURRENCY_ITEMS = {
  diamond: RewardItem.Diamonds,
  rhythm_point: RewardItem.RhythmPoints,
  headphone: RewardItem.Headphones,
} as const;

/** These have a number for each size. */
const PREMIUM_PACKS = { 1: 1, 5: 29, 10: 30, 30: 31 } satisfies Record<PackSize, number>;
const LIMITED_PACKS = { 1: 85, 5: 86, 10: 87, 30: 88 } satisfies Record<PackSize, number>;
const LIMITED_PRISM_PACKS = { 1: 97, 5: 98, 10: 99, 30: 100 } satisfies Record<PackSize, number>;

const packItem = (kind: PackKind, pool: CardPool, size: PackSize): number => {
  const isLimited = pool.kind === "limited";
  switch (kind) {
    case "normal":
      return RewardItem.NormalPack;
    case "premium":
      return isLimited ? LIMITED_PACKS[size] : PREMIUM_PACKS[size];
    case "prism":
      return isLimited ? LIMITED_PRISM_PACKS[size] : RewardItem.PrismPack;
  }
};

/** What single cards are called. The game has no name for ones that are both limited and prism. */
export const cardsItem = ({
  pool,
  isPrism,
}: {
  readonly pool: CardPool;
  readonly isPrism: boolean;
}): number => {
  if (isPrism) return RewardItem.PrismCards;
  return pool.kind === "limited" ? RewardItem.LimitedCards : RewardItem.SingleCards;
};

type Described = {
  readonly item: number;
  readonly quantity: number;
  /** Completes the name of some things in the mailbox, such as the grade of a card. */
  readonly detail: string | null;
};

/** What to show for something before it is opened. */
export const describeGift = (gift: Gift): Described => {
  const plain = (item: number, quantity = 1): Described => ({ item, quantity, detail: null });
  switch (gift.kind) {
    case "currency":
      return plain(CURRENCY_ITEMS[gift.currency], gift.quantity);
    case "theme_changer":
      return plain(RewardItem.ThemeChanger, gift.quantity);
    case "single_cards":
      return {
        item: cardsItem(gift),
        quantity: gift.quantity,
        detail: GRADE_LETTERS[gift.grade],
      };
    case "pack":
      return plain(packItem(gift.pack, gift.pool, gift.size), gift.size);
    case "power_ups":
      return plain(RewardItem.PowerUpCards, gift.quantity);
    case "background":
      return plain(RewardItem.Background);
    case "profile_set":
      return plain(RewardItem.ProfilePictures);
    case "card_choice": {
      const selector = SELECTORS.get(gift.selector);
      return {
        ...plain(RewardItem.CardChoice),
        detail: selector === undefined ? null : GRADE_LETTERS[selector.grade],
      };
    }
    case "box":
      return plain(RewardItem.RandomBox);
    case "cards":
      return {
        item: gift.item,
        quantity: gift.cards.length,
        // Only the names of single cards have a place for it, and those all have the same grade
        detail: gift.cards[0] === undefined ? null : GRADE_LETTERS[gift.cards[0].grade],
      };
  }
};

export type RewardView = {
  /** Some screens only show the tags they know. */
  readonly tag: string;
  readonly item: number;
  readonly quantity: number;
  readonly context: ReadonlyArray<Json>;
  /** Only for a choice between cards, which it names. */
  readonly providableItemCode: number;
};

export const rewardView = (
  tag: string,
  item: number,
  quantity: number,
  context: ReadonlyArray<Json> = [],
): RewardView => ({ tag, item, quantity, context, providableItemCode: 0 });

/** Tells the player about a choice between cards. The game shows its name and says that it is in the mailbox. */
export const choiceView = (tag: string, selector: number): RewardView => ({
  ...rewardView(tag, RewardItem.CardChoice, 1),
  providableItemCode: selector,
});

/**
 * Points for a star pass. The game asks for the state of that pass again when it gets some, and shows how many there
 * are, unless there are none.
 */
export const passPointsView = (tag: string, points: number, starPassID: number): RewardView =>
  rewardView(tag, RewardItem.PassPoints, points, [{ starPassID }]);

/** Keeps replies short. The client would add up several entries of a currency by itself. */
export const mergeRewards = (rewards: ReadonlyArray<RewardView>): ReadonlyArray<RewardView> => {
  const isMergeable = ({ context, item }: RewardView) =>
    context.length === 0 && item !== RewardItem.CardChoice;
  const amounts = new Map<string, RewardView>();
  for (const reward of rewards.filter(isMergeable)) {
    // Diamonds for something the player already had keep their own tag
    const key = `${reward.tag}:${reward.item}`;
    amounts.set(key, {
      ...reward,
      quantity: reward.quantity + (amounts.get(key)?.quantity ?? 0),
    });
  }
  return [...amounts.values(), ...rewards.filter((reward) => !isMergeable(reward))];
};
