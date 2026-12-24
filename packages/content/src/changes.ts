import { Equal } from "effect";
import type { Comeback, WelcomeCalendar } from "./calendars.ts";
import type { CatalogChange } from "./catalogChanges.ts";
import type { EventRun } from "./events.ts";
import type {
  FeaturedPacks,
  GameContent,
  ProductKey,
  ProductTerms,
  ScheduledTheme,
  SongRewards,
} from "./GameContent.ts";
import type { MissionPool } from "./missions.ts";

/** One difference between two versions of the content, for reviews and for the history. */
export type ContentChange =
  | CatalogChange
  | { readonly kind: "scheduled"; readonly theme: ScheduledTheme }
  | { readonly kind: "unscheduled"; readonly theme: ScheduledTheme }
  | { readonly kind: "rescheduled"; readonly from: ScheduledTheme; readonly to: ScheduledTheme }
  | { readonly kind: "event_scheduled"; readonly run: EventRun }
  | { readonly kind: "event_unscheduled"; readonly run: EventRun }
  | { readonly kind: "event_rescheduled"; readonly from: EventRun; readonly to: EventRun }
  | {
      readonly kind: "product";
      readonly product: ProductKey;
      /** Null means whatever the game's own table says. */
      readonly from: ProductTerms | null;
      readonly to: ProductTerms | null;
    }
  | { readonly kind: "featured_packs"; readonly from: FeaturedPacks; readonly to: FeaturedPacks }
  | { readonly kind: "song_rewards"; readonly from: SongRewards; readonly to: SongRewards }
  | { readonly kind: "mission_pool"; readonly from: MissionPool; readonly to: MissionPool }
  | { readonly kind: "welcome"; readonly from: WelcomeCalendar; readonly to: WelcomeCalendar }
  | { readonly kind: "comeback"; readonly from: Comeback; readonly to: Comeback };

const scheduleChanges = (from: GameContent, to: GameContent): ReadonlyArray<ContentChange> => {
  const before = new Map(from.themes.map((theme) => [theme.id, theme]));
  const after = new Set(to.themes.map(({ id }) => id));
  return [
    ...from.themes
      .filter(({ id }) => !after.has(id))
      .map((theme) => ({ kind: "unscheduled", theme }) as const),
    ...to.themes.flatMap((theme): ReadonlyArray<ContentChange> => {
      const old = before.get(theme.id);
      if (old === undefined) return [{ kind: "scheduled", theme }];
      const isSame = old.startsOn === theme.startsOn && old.endsOn === theme.endsOn;
      return isSame ? [] : [{ kind: "rescheduled", from: old, to: theme }];
    }),
  ];
};

const eventChanges = (from: GameContent, to: GameContent): ReadonlyArray<ContentChange> => {
  const before = new Map(from.events.map((run) => [run.id, run]));
  const after = new Set(to.events.map(({ id }) => id));
  return [
    ...from.events
      .filter(({ id }) => !after.has(id))
      .map((run) => ({ kind: "event_unscheduled", run }) as const),
    ...to.events.flatMap((run): ReadonlyArray<ContentChange> => {
      const old = before.get(run.id);
      if (old === undefined) return [{ kind: "event_scheduled", run }];
      const isSame = old.startsAt === run.startsAt && old.endsAt === run.endsAt;
      return isSame ? [] : [{ kind: "event_rescheduled", from: old, to: run }];
    }),
  ];
};

const productChanges = (from: GameContent, to: GameContent): ReadonlyArray<ContentChange> => {
  const byKey = (content: GameContent) =>
    new Map(content.products.map((product) => [`${product.kind}:${product.code}`, product]));
  const before = byKey(from);
  const after = byKey(to);
  return [...new Map([...before, ...after])].flatMap(([key, { kind, code }]) => {
    const old = before.get(key);
    const now = after.get(key);
    if (old?.price === now?.price && old?.isOnSale === now?.isOnSale) return [];
    const terms = (product: ProductTerms | undefined): ProductTerms | null =>
      product === undefined ? null : { price: product.price, isOnSale: product.isOnSale };
    return [{ kind: "product", product: { kind, code }, from: terms(old), to: terms(now) }];
  });
};

export const findChanges = (from: GameContent, to: GameContent): ReadonlyArray<ContentChange> => {
  const packs = [from.featuredPacks, to.featuredPacks] as const;
  const rewards = [from.songRewards, to.songRewards] as const;
  const changes: Array<ContentChange> = [
    ...scheduleChanges(from, to),
    ...eventChanges(from, to),
    ...productChanges(from, to),
  ];
  if (
    packs[0].priceOfTen !== packs[1].priceOfTen ||
    packs[0].priceOfOne !== packs[1].priceOfOne ||
    packs[0].singlesPerDay !== packs[1].singlesPerDay ||
    packs[0].themePercent !== packs[1].themePercent
  ) {
    changes.push({ kind: "featured_packs", from: packs[0], to: packs[1] });
  }
  if (
    rewards[0].diamonds !== rewards[1].diamonds ||
    rewards[0].songsPerDay !== rewards[1].songsPerDay ||
    rewards[0].threeStarBonus !== rewards[1].threeStarBonus
  ) {
    changes.push({ kind: "song_rewards", from: rewards[0], to: rewards[1] });
  }
  const pools = [from.missionPool, to.missionPool] as const;
  if (pools[0].daily !== pools[1].daily || pools[0].weekly !== pools[1].weekly)
    changes.push({ kind: "mission_pool", from: pools[0], to: pools[1] });
  if (!Equal.equals(from.welcome, to.welcome))
    changes.push({ kind: "welcome", from: from.welcome, to: to.welcome });
  if (!Equal.equals(from.comeback, to.comeback))
    changes.push({ kind: "comeback", from: from.comeback, to: to.comeback });
  return changes;
};
