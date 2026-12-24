import { availabilityIn } from "./availability.ts";
import {
  type CardDesign,
  firstRegularCards,
  type GameCatalog,
  memberNames,
  SONG_CODES,
  themesIn,
} from "./catalog.ts";
import { type EventRun, type GameEvent, isRunOf } from "./events.ts";
import { type EventMission, missionsIn, type RegularMission } from "./missions.ts";
import type { NewsBanner } from "./news.ts";
import { passMissions } from "./passes.ts";

/** Something in the draft that the next publication leaves out, because the game could not use it yet. */
export type Waiting =
  | {
      readonly kind: "group" | "members";
      readonly group: string;
      /** Without a card in a regular theme, players would have no way to fill their place in the deck. */
      readonly membersWithoutCard: ReadonlyArray<string>;
    }
  | {
      readonly kind: "theme";
      readonly name: string;
      readonly reason: "no_cards" | "group_waits" | "owned_cards";
    }
  | {
      readonly kind: "song";
      readonly name: string;
      readonly reason: "group_waits" | "no_album_picture";
    }
  | {
      /** Something of an album or an artist that is not in the game yet. */
      readonly kind: "wallpaper" | "profile_set" | "artist_pack";
      readonly name: string;
    }
  | {
      readonly kind: "event" | "mission";
      readonly name: string;
      /** The missions and levels with something that is not in the game. */
      readonly parts: ReadonlyArray<string>;
    }
  | { readonly kind: "bundle" | "news"; readonly name: string };

/** A member who joins a group that players already have decks of. */
export type Newcomer = {
  readonly group: string;
  readonly name: string;
  /** A regular card that fills the new place in the deck. */
  readonly card: number;
};

/** A card that leaves the game, and the one its owners get instead. */
export type ReplacedCard = { readonly from: number; readonly to: number };

export type NextCatalog = {
  readonly catalog: GameCatalog;
  readonly waiting: ReadonlyArray<Waiting>;
  readonly newcomers: ReadonlyArray<Newcomer>;
  /** Cards of members who are not in the group their theme moves to. */
  readonly replaced: ReadonlyArray<ReplacedCard>;
  /** Cards that join a group players already have decks of, where two could end up in one place. */
  readonly unequipped: ReadonlyArray<number>;
};

/**
 * What players could collect after the next publication. New themes only come when an admin has released them. A group
 * comes once each member has a card in a regular theme, and so does a new member of a group that is already there.
 * Whatever has to wait stays the way players have it. Events only come with a place on the schedule, because there are
 * many of them, and missions, offers and news only if everything that they name is in the game.
 */
export const nextCatalog = (
  draft: GameCatalog,
  live: GameCatalog,
  released: ReadonlySet<number>,
  schedule: ReadonlyArray<EventRun>,
  now: number,
): NextCatalog => {
  const artists = new Map(draft.artists.map((artist) => [artist.code, artist]));
  const liveGroups = new Set(live.groups.map(({ code }) => code));
  const liveMembers = new Set(
    live.groups.flatMap(({ members }) => members.map(({ code }) => code)),
  );
  const liveReleases = new Set(live.releases.map(({ id }) => id));
  const coming = draft.releases.filter(({ id }) => released.has(id) || liveReleases.has(id));

  const regularCards = firstRegularCards(coming);

  const waiting: Array<Waiting> = [];
  const newcomers: Array<Newcomer> = [];
  const groups = draft.groups.flatMap((group) => {
    const isLive = liveGroups.has(group.code);
    const names = memberNames(group, artists);
    const members = group.members.filter(
      ({ code }) => liveMembers.has(code) || regularCards.has(code),
    );
    const membersWithoutCard = group.members
      .filter((member) => !members.includes(member))
      .map(({ code }) => names.get(code) ?? "Unknown");
    if (membersWithoutCard.length > 0) {
      waiting.push({ kind: isLive ? "members" : "group", group: group.name, membersWithoutCard });
      if (!isLive) return [];
    }
    for (const { code } of members) {
      const card = regularCards.get(code);
      if (isLive && !liveMembers.has(code) && card !== undefined) {
        newcomers.push({ group: group.name, name: names.get(code) ?? "Unknown", card });
      }
    }
    return [{ ...group, members }];
  });

  const groupCodes = new Set(groups.map(({ code }) => code));
  const memberCodes = new Set(groups.flatMap(({ members }) => members.map(({ code }) => code)));
  const liveThemes = new Map(themesIn(live).map((theme) => [theme.code, theme]));
  const regularThemes = coming.flatMap(({ isLimited, themes }) => (isLimited ? [] : themes));
  /** Another regular card of the same member, for owners of one that leaves the game. */
  const findReplacement = ({ code, member, isPrism }: CardDesign) =>
    regularThemes
      .flatMap(({ cards }) => cards)
      .find((card) => card.member === member && card.isPrism === isPrism && card.code !== code);

  const replaced: Array<ReplacedCard> = [];
  const unequipped: Array<number> = [];
  const releases = coming.flatMap((release) => {
    const themes = release.themes.flatMap((theme) => {
      const before = liveThemes.get(theme.code);
      const cards = theme.cards.filter(({ member }) => memberCodes.has(member));
      const kept = new Set(cards.map(({ code }) => code));
      const lost = (before?.cards ?? [])
        .filter(({ code }) => !kept.has(code))
        .map((card) => ({ from: card.code, to: findReplacement(card)?.code }));
      const swaps = lost.flatMap(({ from, to }) => (to === undefined ? [] : [{ from, to }]));

      const reason = !groupCodes.has(theme.group)
        ? "group_waits"
        : cards.length === 0
          ? "no_cards"
          : swaps.length < lost.length
            ? "owned_cards"
            : undefined;
      if (reason !== undefined) {
        waiting.push({ kind: "theme", name: theme.name, reason });
        return before === undefined ? [] : [before];
      }
      replaced.push(...swaps);
      if (before !== undefined && before.group !== theme.group && liveGroups.has(theme.group))
        unequipped.push(...kept);
      return [{ ...theme, cards }];
    });
    // Only a release from the custom seed is new here and has a date already
    const releasedAt = liveReleases.has(release.id)
      ? release.releasedAt
      : (release.releasedAt ?? now);
    return themes.length === 0 ? [] : [{ ...release, releasedAt, themes }];
  });

  const liveSongs = new Map(live.songs.map((song) => [song.code, song]));
  const looks = new Set(groups.flatMap(({ code, album }) => (album === null ? [] : [code])));
  // The songs of the game's files have a picture of the album, which new ones in their group can use
  const originals = draft.songs.filter(({ code }) => code < SONG_CODES.first);
  const withLook = new Set([...looks, ...originals.map(({ group }) => group)]);
  const songs = draft.songs.flatMap((song) => {
    const before = liveSongs.get(song.code);
    const reason = !groupCodes.has(song.group)
      ? "group_waits"
      : !withLook.has(song.group)
        ? "no_album_picture"
        : undefined;
    if (reason === undefined) return [song];
    if (before !== undefined) return [before];
    waiting.push({ kind: "song", name: song.name, reason });
    return [];
  });

  const usedArtists = new Set(groups.flatMap(({ members }) => members.map(({ artist }) => artist)));
  /** Players can own these, so they stay as they are in the game if the draft of them has to wait. */
  const readyOrLive = <Item extends { readonly code: number; readonly name: string }>(
    kind: "wallpaper" | "profile_set" | "artist_pack",
    items: ReadonlyArray<Item>,
    published: ReadonlyArray<Item>,
    isReady: (item: Item) => boolean,
  ): ReadonlyArray<Item> =>
    items.flatMap((item) => {
      if (isReady(item)) return [item];
      waiting.push({ kind, name: item.name });
      return published.filter(({ code }) => code === item.code);
    });
  const wallpapers = readyOrLive("wallpaper", draft.wallpapers, live.wallpapers, ({ group }) =>
    groupCodes.has(group),
  );
  const profileSets = readyOrLive(
    "profile_set",
    draft.profileSets.map((set) => ({
      ...set,
      pictures: set.pictures.filter(({ member }) => memberCodes.has(member)),
    })),
    live.profileSets,
    ({ group, pictures }) => groupCodes.has(group) && pictures.length > 0,
  );
  const artistPacks = readyOrLive(
    "artist_pack",
    draft.artistPacks,
    live.artistPacks,
    ({ artist }) => usedArtists.has(artist),
  );

  const { isPossible, hasPrize, hasSongs } = availabilityIn({
    groups,
    releases,
    songs,
    wallpapers,
    profileSets,
  });
  const isComplete = (mission: EventMission | RegularMission): boolean =>
    isPossible(mission) && hasPrize(mission.reward);
  /** What keeps an event from working. The boxes of collecting events only offer what is published. */
  const missingIn = (event: GameEvent): ReadonlyArray<string> => {
    switch (event.kind) {
      case "collecting":
        return [];
      case "missions":
        return missionsIn(event).flatMap(({ mission }) =>
          isComplete(mission) ? [] : [mission.text.english],
        );
      case "star_pass":
        return [
          ...passMissions(event).flatMap(({ mission }) =>
            isPossible(mission) ? [] : [mission.text.english],
          ),
          ...event.levels.flatMap(({ free, premium }, index) =>
            (free === null || hasPrize(free)) && hasPrize(premium) ? [] : [`Level ${index + 1}`],
          ),
        ];
      case "calendar":
        return event.days.flatMap((prizes, index) =>
          prizes.every(hasPrize) ? [] : [`Day ${index + 1}`],
        );
    }
  };
  const events = draft.events
    .filter((event) => schedule.some((run) => isRunOf(run, event)))
    .flatMap((event) => {
      const parts = missingIn(event);
      if (parts.length === 0) return [event];
      waiting.push({ kind: "event", name: event.name.english, parts });
      return live.events.filter(({ kind, code }) => kind === event.kind && code === event.code);
    });
  const missions = draft.missions.flatMap((mission) => {
    if (isComplete(mission)) return [mission];
    const name = mission.title.english;
    waiting.push({ kind: "mission", name, parts: [mission.text.english] });
    return live.missions.filter(({ code }) => code === mission.code);
  });

  const bundles = draft.bundles.filter(({ name, contents }) => {
    const isReady = contents.every(hasPrize);
    if (!isReady) waiting.push({ kind: "bundle", name: name.english });
    return isReady;
  });

  const isReachable = ({ link }: NewsBanner): boolean => {
    switch (link.kind) {
      case "event":
        return schedule.some(
          (run) => run.id === link.run && events.some((event) => isRunOf(run, event)),
        );
      case "songs":
        return hasSongs(link.songs);
      default:
        return true;
    }
  };
  const news = draft.news.filter((banner) => {
    const isReady = isReachable(banner);
    if (!isReady) waiting.push({ kind: "news", name: banner.name });
    return isReady;
  });

  const catalog = {
    artists: [],
    groups,
    edges: [],
    releases,
    songs,
    events,
    missions,
    wallpapers,
    profileSets,
    artistPacks,
    bundles,
    news,
  };
  const usedEdges = new Set(themesIn(catalog).map(({ edges }) => edges));
  return {
    catalog: {
      ...catalog,
      artists: draft.artists.filter(({ code }) => usedArtists.has(code)),
      edges: draft.edges.filter(({ code }) => usedEdges.has(code)),
    },
    waiting,
    newcomers,
    replaced,
    unequipped,
  };
};
