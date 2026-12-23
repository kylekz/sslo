/** The client's numbers for the things a reward can hold. */
export const RewardItem = {
  NormalPack: 0,
  SingleCard: 2,
  CardSlots: 3,
  Diamonds: 9,
  RhythmPoints: 10,
  Headphones: 11,
  ThemeChanger: 14,
} as const;

/** One entry of a reward list. Some screens only show the tags they know. */
export const rewardView = (tag: string, item: number, quantity: number, context: ReadonlyArray<unknown> = []) => ({
  tag,
  item,
  quantity,
  context,
  providableItemCode: 0,
});
