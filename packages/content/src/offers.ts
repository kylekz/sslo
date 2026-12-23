import type { FeaturedPacks, GameContent, ScheduledTheme } from "./GameContent.ts";
import { startOfDay } from "./koreanDays.ts";

/** One of the two packs that sell a scheduled theme. */
export type PackOffer = {
  /** The number the game buys it with. */
  readonly code: number;
  readonly theme: ScheduledTheme;
  readonly size: 10 | 1;
  readonly price: number;
  /** How many a player can buy a day, or null for no limit. */
  readonly perDay: number | null;
  readonly startsAt: number;
  readonly endsAt: number;
};

/** The game's own offers end before this. The game stores the number in 16 bits, so it cannot pass 32,767. */
const FIRST_CODE = 10_000;

const offersOf = (theme: ScheduledTheme, packs: FeaturedPacks): ReadonlyArray<PackOffer> => {
  const code = FIRST_CODE + theme.id * 2;
  const window = { startsAt: startOfDay(theme.startsOn), endsAt: startOfDay(theme.endsOn) };
  return [
    { code, theme, size: 10, price: packs.priceOfTen, perDay: null, ...window },
    {
      code: code + 1,
      theme,
      size: 1,
      price: packs.priceOfOne,
      perDay: packs.singlesPerDay,
      ...window,
    },
  ];
};

export const packOffers = (content: GameContent): ReadonlyArray<PackOffer> =>
  content.themes.flatMap((theme) => offersOf(theme, content.featuredPacks));
