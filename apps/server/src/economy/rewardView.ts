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
  PremiumPack5: 29,
  PremiumPack10: 30,
  PrismPack: 64,
  ArtistPack: 83,
} as const;

const CURRENCY_ITEMS = {
  diamond: RewardItem.Diamonds,
  rhythm_point: RewardItem.RhythmPoints,
  headphone: RewardItem.Headphones,
} as const;

/** What to show for a gift, before it is opened. */
export const describeGift = (gift: Gift) => {
  switch (gift.kind) {
    case "currency":
      return { item: CURRENCY_ITEMS[gift.currency], quantity: gift.quantity };
    case "theme_changer":
      return { item: RewardItem.ThemeChanger, quantity: gift.quantity };
    case "cards":
      return { item: gift.item, quantity: gift.cards.length };
  }
};

export type RewardView = {
  /** Some screens only show the tags they know. */
  readonly tag: string;
  readonly item: number;
  readonly quantity: number;
  readonly context: ReadonlyArray<Json>;
  readonly providableItemCode: number;
};

export const rewardView = (
  tag: string,
  item: number,
  quantity: number,
  context: ReadonlyArray<Json> = [],
): RewardView => ({ tag, item, quantity, context, providableItemCode: 0 });

/** Keeps replies short. The client would add up several entries of a currency by itself. */
export const mergeRewards = (rewards: ReadonlyArray<RewardView>): ReadonlyArray<RewardView> => {
  const currencies = new Map<number, RewardView>();
  for (const reward of rewards.filter(({ context }) => context.length === 0)) {
    currencies.set(reward.item, {
      ...reward,
      quantity: reward.quantity + (currencies.get(reward.item)?.quantity ?? 0),
    });
  }
  return [...currencies.values(), ...rewards.filter(({ context }) => context.length > 0)];
};
