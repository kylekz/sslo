import type { PrizeOptions } from "@/lib/describe";
import type { CardPool, Prize } from "@sslo/content/prizes";
import { GIFT_SELECTORS } from "@sslo/content/selectors";

const REGULAR: CardPool = { kind: "regular" };

/** What each kind starts with. Boxes are missing, because only events say what is in them. */
export const newPrizes = ({ backgrounds, profileSets }: PrizeOptions) =>
  [
    { label: "Card pack", prize: { kind: "pack", pack: "premium", pool: REGULAR, size: 10 } },
    {
      label: "Cards",
      prize: { kind: "single_cards", pool: REGULAR, grade: 4, isPrism: false, quantity: 1 },
    },
    { label: "Card to choose", prize: { kind: "card_choice", selector: GIFT_SELECTORS[0] } },
    { label: "Power-up cards", prize: { kind: "power_ups", percent: 100, quantity: 1 } },
    ...backgrounds.slice(0, 1).map(({ code }) => ({
      label: "Wallpaper",
      prize: { kind: "background", code } as const,
    })),
    ...profileSets.slice(0, 1).map(({ code }) => ({
      label: "Profile pictures",
      prize: { kind: "profile_set", code } as const,
    })),
  ] satisfies ReadonlyArray<{ label: string; prize: Prize }>;
