import type { ProductInfo } from "@/lib/server/gameTables.server";
import type { LedgerCause } from "@/lib/server/playerDirectory.server";
import type { AdminAction, GiftItems } from "@sslo/content/adminActions";
import type { ContentChange } from "@sslo/content/changes";
import type { ProductKey, ProductTerms, ScheduledTheme } from "@sslo/content/GameContent";
import { formatDay, formatLastDay, formatNumber, plural } from "./format";

export type GameInfo = {
  readonly releases: ReadonlyArray<{ readonly id: number; readonly name: string }>;
  readonly products: ReadonlyArray<ProductInfo>;
};

export const releaseName = ({ releases }: GameInfo, code: number): string =>
  releases.find((release) => release.id === code)?.name ?? `Theme ${code}`;

export const findProduct = ({ products }: GameInfo, key: ProductKey): ProductInfo | undefined =>
  products.find(({ kind, code }) => kind === key.kind && code === key.code);

const describeDates = ({ startsOn, endsOn }: ScheduledTheme): string =>
  `${formatDay(startsOn)} to ${formatLastDay(endsOn)}`;

/** One change in words. `from` and `to` are left out where there is nothing to compare. */
export type ChangeText = {
  readonly title: string;
  readonly from?: string;
  readonly to?: string;
};

export const describeChange = (game: GameInfo, change: ContentChange): ChangeText => {
  switch (change.kind) {
    case "theme_added":
      return {
        title: `${releaseName(game, change.theme.release)} added`,
        to: describeDates(change.theme),
      };
    case "theme_removed":
      return {
        title: `${releaseName(game, change.theme.release)} removed`,
        from: describeDates(change.theme),
      };
    case "theme_moved":
      return {
        title: `${releaseName(game, change.to.release)} moved`,
        from: describeDates(change.from),
        to: describeDates(change.to),
      };
    case "product": {
      const product = findProduct(game, change.product);
      const describe = (terms: ProductTerms | null) =>
        terms?.isOnSale === false
          ? "Not on sale"
          : `${formatNumber(terms?.price ?? product?.price ?? 0)} ${product?.currency}`;
      return {
        title: product?.name ?? "Unknown product",
        from: describe(change.from),
        to: describe(change.to),
      };
    }
    case "featured_packs": {
      const describe = ({
        priceOfTen,
        priceOfOne,
        singlesPerDay,
        themePercent,
      }: typeof change.to) =>
        `${priceOfTen} for 10, ${priceOfOne} for 1, ${singlesPerDay} a day, ${themePercent}% theme cards`;
      return {
        title: "Limited packs",
        from: describe(change.from),
        to: describe(change.to),
      };
    }
    case "song_rewards": {
      const describe = ({ diamonds, songsPerDay, threeStarBonus }: typeof change.to) =>
        `${plural(diamonds, "diamond")} for ${plural(songsPerDay, "song")} a day, ${threeStarBonus} for three stars`;
      return { title: "Song rewards", from: describe(change.from), to: describe(change.to) };
    }
  }
};

export const describeItems = (items: GiftItems): string =>
  [
    items.diamonds > 0 && plural(items.diamonds, "diamond"),
    items.rhythmPoints > 0 && plural(items.rhythmPoints, "rhythm point"),
    items.headphones > 0 && plural(items.headphones, "headphone"),
    items.themeChangers > 0 && plural(items.themeChangers, "theme exchanger"),
  ]
    .filter(Boolean)
    .join(", ");

export const describeAction = (action: AdminAction, nickname: string | null): string => {
  switch (action.kind) {
    case "content_changed":
      return "Changed the draft";
    case "draft_discarded":
      return `Discarded ${plural(action.changes.length, "change")}`;
    case "published":
      return `Published ${plural(action.changes.length, "change")}`;
    case "theme_created":
      return `Created the theme ${action.name}`;
    case "theme_changed":
      return `Changed the theme ${action.name}`;
    case "theme_deleted":
      return `Deleted the theme ${action.name}`;
    case "gift_sent":
      return action.players === null
        ? `Sent a gift to ${nickname ?? "a deleted player"}`
        : `Sent a gift to all ${plural(action.players, "player")}`;
  }
};

const DIFFICULTIES = ["easy", "normal", "hard"] as const;

const causes = new Map(
  Object.entries({
    achievement: "Card book achievement",
    attendance: "Attendance",
    buyArtistPack: "Bought an artist pack",
    buyHeadphone: "Bought headphones",
    buyRhythmPoint: "Bought rhythm points",
    buySpecialItem: "Bought a theme exchanger",
    league: "Weekly league",
    limited: "Opened a limited pack",
    mail: "Taken from the mailbox",
    mission: "Mission",
    nickname: "Changed nickname",
    pack: "Opened a card pack",
    playtime: "Time spent in the game",
    refill: "Refilled over time",
    sell: "Sold cards",
    slots: "Bought room for cards",
    starter: "Welcome gift",
    upgrade: "Powered up a card",
  }),
);

export const describeCause = (cause: LedgerCause): string =>
  cause.kind === "song"
    ? `Played ${cause.name} (${DIFFICULTIES[cause.difficulty]})`
    : (causes.get(cause.name) ?? cause.name);

const LEAGUES = ["Bronze", "Silver", "Gold"];
const STEPS = ["I", "II", "III"];

/** From 0 for Bronze I to 8 for Gold III. */
export const describeLeague = (leagueClass: number): string =>
  `${LEAGUES[Math.trunc(leagueClass / 3)]} ${STEPS[leagueClass % 3]}`;
