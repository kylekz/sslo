import type { GameCatalog } from "./catalog.ts";
import { type EventRun, isRunOf } from "./events.ts";
import type { FeaturedPacks, GameContent, ScheduledTheme } from "./GameContent.ts";
import { momentOf, startOfDay } from "./koreanDays.ts";
import type { StarPass } from "./passes.ts";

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

/** The premium side of a star pass, which every player can buy once while the pass is on. */
export type PassOffer = {
  /** The number the game buys it with. */
  readonly code: number;
  readonly run: EventRun;
  readonly pass: StarPass;
  readonly price: number;
  readonly startsAt: number;
  readonly endsAt: number;
};

/** Between the game's own offers, which end before 2,000, and the packs. So there is room for 7,999 runs. */
const FIRST_PASS_CODE = 2_000;

export const passOffers = ({
  content,
  catalog,
}: {
  readonly content: Pick<GameContent, "events">;
  readonly catalog: Pick<GameCatalog, "events">;
}): ReadonlyArray<PassOffer> =>
  content.events.flatMap((run) =>
    catalog.events.flatMap((pass) =>
      pass.kind === "star_pass" && isRunOf(run, pass)
        ? [
            {
              code: FIRST_PASS_CODE + run.id,
              run,
              pass,
              price: pass.premiumPrice,
              startsAt: momentOf(run.startsAt),
              endsAt: momentOf(run.endsAt),
            },
          ]
        : [],
    ),
  );
