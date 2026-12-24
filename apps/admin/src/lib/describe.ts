import type { CatalogAction } from "@/lib/server/activityLog.server";
import type { ProductInfo } from "@/lib/server/gameTables.server";
import type { LedgerCause } from "@/lib/server/playerDirectory.server";
import { LEVELS } from "@sslo/beatmaps/chart";
import type { AdminAction, GiftItems } from "@sslo/content/adminActions";
import type { Item } from "@sslo/content/catalogChanges";
import type { ContentChange } from "@sslo/content/changes";
import { type EventRun, isRunOf } from "@sslo/content/events";
import type { ProductKey, ProductTerms, ScheduledTheme } from "@sslo/content/GameContent";
import { momentOf } from "@sslo/content/koreanDays";
import type { Waiting } from "@sslo/content/nextCatalog";
import { describePrize, type PrizeNames } from "@sslo/content/prizes";
import type { Price } from "@sslo/content/storeItems";
import { formatDay, formatLastDay, formatNumber, formatTime, plural } from "./format";

export type GameInfo = {
  readonly releases: ReadonlyArray<{ readonly id: number; readonly name: string }>;
  readonly products: ReadonlyArray<ProductInfo>;
  readonly events: ReadonlyArray<{
    readonly kind: EventRun["kind"];
    readonly code: number;
    readonly name: string;
  }>;
};

export const releaseName = ({ releases }: GameInfo, code: number): string =>
  releases.find((release) => release.id === code)?.name ?? `Theme ${code}`;

export const findProduct = ({ products }: GameInfo, key: ProductKey): ProductInfo | undefined =>
  products.find(({ kind, code }) => kind === key.kind && code === key.code);

export const describeDates = ({
  startsOn,
  endsOn,
}: Pick<ScheduledTheme, "startsOn" | "endsOn">): string =>
  `${formatDay(startsOn)} to ${formatLastDay(endsOn)}`;

export const eventName = ({ events }: Pick<GameInfo, "events">, run: EventRun): string =>
  events.find((event) => isRunOf(run, event))?.name ?? `Event ${run.event}`;

export const describeTimes = ({
  startsAt,
  endsAt,
}: Pick<EventRun, "startsAt" | "endsAt">): string =>
  `${formatTime(momentOf(startsAt))} to ${formatTime(momentOf(endsAt))}`;

export const describePrice = ({ currency, amount }: Price): string =>
  `${formatNumber(amount)} ${currency === "diamond" ? "diamonds" : "rhythm points"}`;

/** Such as "until 5 Jan 2027, 14:00", or nothing for something that is always on sale. */
export const describeSale = ({
  startsAt,
  endsAt,
}: {
  readonly startsAt: string | null;
  readonly endsAt: string | null;
}): string =>
  [
    startsAt !== null && `from ${formatTime(momentOf(startsAt))}`,
    endsAt !== null && `until ${formatTime(momentOf(endsAt))}`,
  ]
    .filter(Boolean)
    .join(" ");

/** One change in words. `from` and `to` are left out where there is nothing to compare. */
export type ChangeText = {
  readonly title: string;
  readonly from?: string;
  readonly to?: string;
};

/** What a change goes from and to, or something else if that looks the same. */
const differently = (from: string, to: string, otherwise: string): Omit<ChangeText, "title"> =>
  from === to ? { to: otherwise } : { from, to };

export const describeChange = (game: GameInfo, change: ContentChange): ChangeText => {
  switch (change.kind) {
    case "scheduled":
      return {
        title: `${releaseName(game, change.theme.release)} on the schedule`,
        to: describeDates(change.theme),
      };
    case "unscheduled":
      return {
        title: `${releaseName(game, change.theme.release)} off the schedule`,
        from: describeDates(change.theme),
      };
    case "rescheduled":
      return {
        title: `${releaseName(game, change.to.release)} moved`,
        from: describeDates(change.from),
        to: describeDates(change.to),
      };
    case "event_scheduled":
      return { title: `${eventName(game, change.run)} runs`, to: describeTimes(change.run) };
    case "event_unscheduled":
      return {
        title: `${eventName(game, change.run)} off the schedule`,
        from: describeTimes(change.run),
      };
    case "event_rescheduled":
      return {
        title: `${eventName(game, change.to)} moved`,
        from: describeTimes(change.from),
        to: describeTimes(change.to),
      };
    case "event_changed":
      return {
        title: `Event ${change.name}`,
        to: "Other texts, pictures, boxes, missions, levels or days",
      };
    case "mission_added":
      return { title: change.name, to: "New daily or weekly mission" };
    case "mission_changed":
      return { title: change.name, to: "Other goal, reward or text of a daily or weekly mission" };
    case "mission_removed":
      return { title: change.name, to: "No longer a daily or weekly mission" };
    case "mission_pool": {
      const describe = ({ daily, weekly }: typeof change.to) => `${daily} a day, ${weekly} a week`;
      return {
        title: "Missions from the pool",
        from: describe(change.from),
        to: describe(change.to),
      };
    }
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
    case "welcome": {
      const describe = ({ isOn, lasts, days }: typeof change.to) =>
        isOn
          ? `${plural(days.length, "day")} with gifts, for ${plural(lasts, "day")} after signing up`
          : "Off";
      return {
        title: "Gifts for new players",
        ...differently(describe(change.from), describe(change.to), "Other gifts"),
      };
    }
    case "comeback": {
      const describe = ({ isOn, daysAway }: typeof change.to) =>
        isOn ? `On, after ${plural(daysAway, "day")} away` : "Off";
      return {
        title: "Gifts for returning players",
        ...differently(describe(change.from), describe(change.to), "Other gifts"),
      };
    }
    case "group_added":
      return {
        title: change.name,
        to: `New group with ${plural(change.members, "card")} in a deck`,
      };
    case "group_changed":
      return { title: change.name, to: "New look, or other names or order of the members" };
    case "members_added":
      return { title: change.group, to: `${change.members.join(", ")} joins` };
    case "theme_added":
      return {
        title: change.name,
        to: `New ${change.isLimited ? "limited" : "regular"} theme of ${change.group}, ${plural(change.cards, "card")}`,
      };
    case "theme_changed":
      return { title: change.name, to: "New name, lettering or card edges" };
    case "theme_moved":
      return { title: change.name, from: change.from, to: change.to };
    // A song often has the name of a theme
    case "song_moved":
      return { title: `Song ${change.name}`, from: change.from, to: change.to };
    case "song_added":
      return { title: `Song ${change.name}`, to: `New song of ${change.group}` };
    case "song_recorded":
      return { title: `Song ${change.name}`, to: "New audio or beatmaps" };
    case "song_changed":
      return { title: `Song ${change.name}`, to: "New title, track number, date or genre" };
    case "song_hidden":
      return { title: `Song ${change.name}`, to: "Hidden from the list of songs" };
    case "song_shown":
      return { title: `Song ${change.name}`, to: "Back in the list of songs" };
    case "cards_replaced":
      return {
        title: change.theme,
        to: `Cards of ${change.members.join(", ")} turn into another regular card of the same artist`,
      };
    case "cards_added":
      return { title: change.theme, to: `New cards of ${change.members.join(", ")}` };
    case "cards_changed":
      return { title: change.theme, to: `Other pictures of ${change.members.join(", ")}` };
    case "artist_changed":
      return { title: change.name, to: "New name or dates" };
    case "item_added":
      return { title: itemTitle(change.item, change.name), to: "New" };
    case "item_changed":
      return { title: itemTitle(change.item, change.name), to: "Changed" };
    case "item_removed":
      return {
        title: itemTitle(change.item, change.name),
        to: change.item === "news" ? "No longer in the lobby" : "No longer in the shop",
      };
    case "news_order":
      return { title: "Order of the news", to: change.names.join(", ") };
    case "edges_changed":
      return { title: `Card edges ${change.name}`, to: "Other pictures" };
  }
};

/** Wallpapers, and sets of profile pictures and offers, have the name of a theme or an event too. */
const ITEMS = {
  wallpaper: "wallpaper",
  profile_set: "profile pictures",
  artist_pack: "artist pack",
  bundle: "offer",
  news: "news",
} satisfies Record<Item, string>;

const itemTitle = (item: Item, name: string): string =>
  `${ITEMS[item].slice(0, 1).toUpperCase()}${ITEMS[item].slice(1)} ${name}`;

type WaitingText = { readonly title: string; readonly reason: string };

const THEME_REASONS = {
  group_waits: "Its group is not ready yet",
  no_cards: "No member who is in the game has a card in it",
  owned_cards:
    "Players own cards of someone who is not in its new group and has no other regular card",
} satisfies Record<Extract<Waiting, { kind: "theme" }>["reason"], string>;

const SONG_REASONS = {
  group_waits: "Its group is not ready yet",
  no_album_picture: "Its group has no picture of the album for the list of songs yet",
} satisfies Record<Extract<Waiting, { kind: "song" }>["reason"], string>;

/** Why something in the draft cannot be published yet. */
export const describeWaiting = (item: Waiting): WaitingText => {
  switch (item.kind) {
    case "group":
      return {
        title: item.group,
        reason: `No card in a released regular theme yet: ${item.membersWithoutCard.join(", ")}`,
      };
    case "members":
      return {
        title: `${item.membersWithoutCard.join(", ")} in ${item.group}`,
        reason: "No card in a regular theme yet, so players could not fill the place in their deck",
      };
    case "theme":
      return {
        title: item.name,
        reason: THEME_REASONS[item.reason],
      };
    case "song":
      return { title: item.name, reason: SONG_REASONS[item.reason] };
    case "wallpaper":
    case "profile_set":
      return { title: itemTitle(item.kind, item.name), reason: "Its album is not ready yet" };
    case "artist_pack":
      return {
        title: itemTitle(item.kind, item.name),
        reason: "Its artist is not in the game yet",
      };
    case "bundle":
      return {
        title: itemTitle(item.kind, item.name),
        reason: "Something in it is not in the game yet, or free for everyone",
      };
    case "news":
      return {
        title: itemTitle(item.kind, item.name),
        reason: "It leads to an event that does not run, or to songs that are not in the game",
      };
    case "event":
    case "mission":
      return {
        title: item.name,
        reason: `Something in it is not in the game yet, or a hidden song: ${item.parts.join("; ")}`,
      };
  }
};

type Named = { readonly code: number; readonly name: string };

/** Everything that a prize can name. */
export type PrizeOptions = {
  readonly themes: ReadonlyArray<Named>;
  readonly groups: ReadonlyArray<Named>;
  readonly artists: ReadonlyArray<Named>;
  readonly backgrounds: ReadonlyArray<Named>;
  readonly profileSets: ReadonlyArray<Named>;
};

const nameIn = (options: ReadonlyArray<Named>) => (code: number) =>
  options.find((option) => option.code === code)?.name ?? `${code}`;

export const prizeNames = (options: PrizeOptions): PrizeNames => ({
  theme: nameIn(options.themes),
  group: nameIn(options.groups),
  artist: nameIn(options.artists),
  background: nameIn(options.backgrounds),
  profileSet: nameIn(options.profileSets),
});

export const describeItems = (items: GiftItems, names: PrizeNames): string =>
  [
    items.diamonds > 0 && plural(items.diamonds, "diamond"),
    items.rhythmPoints > 0 && plural(items.rhythmPoints, "rhythm point"),
    items.headphones > 0 && plural(items.headphones, "headphone"),
    items.themeChangers > 0 && plural(items.themeChangers, "theme exchanger"),
    ...(items.prizes ?? []).map((prize) => describePrize(prize, names)),
  ]
    .filter(Boolean)
    .join(", ");

const CATALOG_CHANGES = {
  created: "Created",
  changed: "Changed",
  deleted: "Deleted",
  released: "Released",
  held_back: "Held back",
} satisfies Record<CatalogAction["change"], string>;

const SUBJECTS = {
  theme: "theme",
  group: "group",
  artist: "artist",
  card_edges: "card edges",
  song: "song",
  event: "event",
  mission: "mission",
  ...ITEMS,
} satisfies Record<CatalogAction["subject"], string>;

export const describeAction = (action: AdminAction, nickname: string | null): string => {
  switch (action.kind) {
    case "content_changed":
      return "Changed the draft";
    case "draft_discarded":
      return `Discarded ${plural(action.changes.length, "change")}`;
    case "published":
      return `Published ${plural(action.changes.length, "change")}`;
    case "catalog_changed":
      return `${CATALOG_CHANGES[action.change]} the ${SUBJECTS[action.subject]} ${action.name}`;
    case "gift_sent":
      return action.players === null
        ? `Sent a gift to ${nickname ?? "a deleted player"}`
        : `Sent a gift to all ${plural(action.players, "player")}`;
  }
};

const causes = new Map(
  Object.entries({
    achievement: "Card book achievement",
    attendance: "Attendance",
    calendar: "Attendance calendar",
    buyArtistPack: "Bought an artist pack",
    buyHeadphone: "Bought headphones",
    buyRhythmPoint: "Bought rhythm points",
    buySpecialItem: "Bought a theme exchanger",
    bundle: "Bought an offer in the shop",
    comeback: "Gift for a returning player",
    event: "Opened a box in an event",
    grade: "Merged two cards",
    league: "Weekly league",
    limited: "Opened a limited pack",
    mail: "Taken from the mailbox",
    mission: "Mission",
    nickname: "Changed nickname",
    pack: "Opened a card pack",
    pass: "Star pass",
    passLevel: "Bought levels of a star pass",
    passPremium: "Bought a premium pass",
    playtime: "Time spent in the game",
    refill: "Refilled over time",
    sell: "Sold cards",
    slots: "Bought room for cards",
    starter: "Welcome gift",
    upgrade: "Powered up a card",
    wallpaper: "Bought a wallpaper",
    welcome: "Gift for a new player",
  }),
);

export const describeCause = (cause: LedgerCause): string =>
  cause.kind === "song"
    ? `Played ${cause.name} (${LEVELS[cause.difficulty]})`
    : (causes.get(cause.name) ?? cause.name);

const LEAGUES = ["Bronze", "Silver", "Gold"];
const STEPS = ["I", "II", "III"];

/** From 0 for Bronze I to 8 for Gold III. */
export const describeLeague = (leagueClass: number): string =>
  `${LEAGUES[Math.trunc(leagueClass / 3)]} ${STEPS[leagueClass % 3]}`;
