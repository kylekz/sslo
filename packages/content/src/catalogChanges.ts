import { Equal } from "effect";
import {
  type Artist,
  type CardDesign,
  type CardEdges,
  type GameCatalog,
  GRADE_LETTERS,
  type Group,
  memberNames,
  type Song,
  type SongDetails,
  type Theme,
  themesIn,
} from "./catalog.ts";
import { readableText } from "./missionTexts.ts";

export type StoreItem = "wallpaper" | "profile_set" | "artist_pack" | "bundle";
/** Things that are added, changed and removed as a whole. */
export type Item = StoreItem | "news";

/** One difference between two versions of what players can collect. It holds names, so it stays readable for good. */
export type CatalogChange =
  | { readonly kind: "news_order"; readonly names: ReadonlyArray<string> }
  | { readonly kind: "group_added"; readonly name: string; readonly members: number }
  | { readonly kind: "group_changed"; readonly name: string }
  | {
      readonly kind: "members_added";
      readonly group: string;
      readonly members: ReadonlyArray<string>;
    }
  | {
      readonly kind: "theme_added";
      readonly name: string;
      readonly group: string;
      readonly isLimited: boolean;
      readonly cards: number;
    }
  | { readonly kind: "theme_changed"; readonly name: string }
  | {
      readonly kind: "theme_moved" | "song_moved";
      readonly name: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: "cards_added" | "cards_changed" | "cards_replaced";
      readonly theme: string;
      readonly members: ReadonlyArray<string>;
    }
  | { readonly kind: "song_added"; readonly name: string; readonly group: string }
  | {
      readonly kind: "song_changed" | "song_recorded" | "song_hidden" | "song_shown";
      readonly name: string;
    }
  | { readonly kind: "artist_changed" | "edges_changed" | "event_changed"; readonly name: string }
  | {
      /** Something the shop sells, or that players can get as a reward, or a banner. */
      readonly kind: "item_added" | "item_changed" | "item_removed";
      readonly item: Item;
      readonly name: string;
    }
  | {
      /** A daily or weekly mission. */
      readonly kind: "mission_added" | "mission_changed" | "mission_removed";
      readonly name: string;
    };

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>) =>
  new Map(rows.map((row) => [row.code, row]));

const isSameArtist = (one: Artist, other: Artist) =>
  one.name === other.name &&
  one.birthday === other.birthday &&
  one.debutedOn === other.debutedOn &&
  one.debutAlbum === other.debutAlbum;

export const hasSamePictures = (one: CardDesign, other: CardDesign): boolean =>
  one.small === other.small && one.large === other.large;

const isSameEdges = (one: CardEdges, other: CardEdges) =>
  GRADE_LETTERS.every((grade) => one.pictures[grade] === other.pictures[grade]);

/** Whether a group that already existed looks the same. New members are a change of their own. */
const isSameGroup = (before: Group, after: Group) => {
  const members = byCode(before.members);
  const kept = after.members.filter(({ code }) => members.has(code));
  return (
    before.name === after.name &&
    before.emblem === after.emblem &&
    before.cover === after.cover &&
    before.background === after.background &&
    before.album?.picture === after.album?.picture &&
    before.album?.colour === after.album?.colour &&
    before.album?.textColour === after.album?.textColour &&
    kept.every((member, index) => {
      const old = before.members[index];
      return (
        old?.code === member.code &&
        old.artist === member.artist &&
        old.lettering === member.lettering &&
        old.portrait === member.portrait &&
        old.smallPlaceholder === member.smallPlaceholder &&
        old.largePlaceholder === member.largePlaceholder
      );
    })
  );
};

const isSameLook = (one: Theme, other: Theme) =>
  one.name === other.name &&
  one.edges === other.edges &&
  one.smallName === other.smallName &&
  one.largeName === other.largeName;

const groupChanges = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> => {
  const before = byCode(from.groups);
  const artists = byCode(to.artists);
  return to.groups.flatMap((group): ReadonlyArray<CatalogChange> => {
    const { name, members } = group;
    const old = before.get(group.code);
    if (old === undefined) return [{ kind: "group_added", name, members: members.length }];
    const known = byCode(old.members);
    const names = memberNames(group, artists);
    const added = members.filter(({ code }) => !known.has(code));
    const changes: Array<CatalogChange> = [];
    if (added.length > 0) {
      const joined = added.map(({ code }) => names.get(code) ?? "Unknown");
      changes.push({ kind: "members_added", group: name, members: joined });
    }
    if (!isSameGroup(old, group)) changes.push({ kind: "group_changed", name });
    return changes;
  });
};

const themeChanges = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> => {
  const before = byCode(themesIn(from));
  const groups = byCode(to.groups);
  const artists = byCode(to.artists);
  /** The names of all members, by the number they have in their group. */
  const names = new Map(
    [...from.groups, ...to.groups].flatMap((group) => [...memberNames(group, artists)]),
  );
  return to.releases.flatMap(({ isLimited, themes }) =>
    themes.flatMap((theme): ReadonlyArray<CatalogChange> => {
      const { name, cards } = theme;
      const group = groups.get(theme.group);
      const old = before.get(theme.code);
      if (old === undefined) {
        const added = { name, group: group?.name ?? "Unknown", isLimited, cards: cards.length };
        return [{ kind: "theme_added", ...added }];
      }
      const known = byCode(old.cards);
      const membersOf = (codes: ReadonlyArray<{ readonly member: number }>) => [
        ...new Set(codes.map(({ member }) => names.get(member) ?? "Unknown")),
      ];
      const added = membersOf(cards.filter(({ code }) => !known.has(code)));
      const changed = membersOf(
        cards.filter((card) => !hasSamePictures(known.get(card.code) ?? card, card)),
      );
      const kept = new Set(cards.map(({ code }) => code));
      const replaced = membersOf(old.cards.filter(({ code }) => !kept.has(code)));
      const changes: Array<CatalogChange> = [];
      if (old.group !== theme.group) {
        const former = from.groups.find(({ code }) => code === old.group)?.name ?? "Unknown";
        changes.push({ kind: "theme_moved", name, from: former, to: group?.name ?? "Unknown" });
      }
      if (replaced.length > 0)
        changes.push({ kind: "cards_replaced", theme: name, members: replaced });
      if (!isSameLook(old, theme)) changes.push({ kind: "theme_changed", name });
      if (added.length > 0) changes.push({ kind: "cards_added", theme: name, members: added });
      if (changed.length > 0)
        changes.push({ kind: "cards_changed", theme: name, members: changed });
      return changes;
    }),
  );
};

/** Every file has a hash of its content in its path, so the numbers cannot differ without them. */
const isSameRecording = (one: SongDetails | null, other: SongDetails | null) =>
  (["audio", "preview", "easy", "normal", "hard"] as const).every(
    (file) => one?.[file] === other?.[file],
  );

const hasSameFacts = (one: Song, other: Song) =>
  one.name === other.name &&
  // A song of the original game gets facts together with its first recording, which counts already
  (one.details === null ||
    (one.details.trackNumber === other.details?.trackNumber &&
      one.details.releasedOn === other.details.releasedOn &&
      one.details.genre === other.details.genre));

const songChanges = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> => {
  const before = byCode(from.songs);
  const nameOf = ({ groups }: GameCatalog, code: number) =>
    groups.find((group) => group.code === code)?.name ?? "Unknown";
  return to.songs.flatMap((song): ReadonlyArray<CatalogChange> => {
    const { code, name, group, isHidden, details } = song;
    const old = before.get(code);
    if (old === undefined) return [{ kind: "song_added", name, group: nameOf(to, group) }];
    const changes: Array<CatalogChange> = [];
    if (old.group !== group)
      changes.push({
        kind: "song_moved",
        name,
        from: nameOf(from, old.group),
        to: nameOf(to, group),
      });
    if (!isSameRecording(old.details, details)) changes.push({ kind: "song_recorded", name });
    if (!hasSameFacts(old, song)) changes.push({ kind: "song_changed", name });
    if (old.isHidden !== isHidden)
      changes.push({ kind: isHidden ? "song_hidden" : "song_shown", name });
    return changes;
  });
};

/** Only what was published before. A new event is on the schedule, which counts it already. */
const changedEvents = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> =>
  to.events
    .filter((event) =>
      from.events.some(
        (old) => old.kind === event.kind && old.code === event.code && !Equal.equals(old, event),
      ),
    )
    .map(({ name }) => ({ kind: "event_changed", name: name.english }));

/** By their texts, because several can have the same title. */
const missionChanges = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> => {
  const before = byCode(from.missions);
  const after = byCode(to.missions);
  return [
    ...from.missions
      .filter(({ code }) => !after.has(code))
      .map((mission) => ({ kind: "mission_removed", name: readableText(mission) }) as const),
    ...to.missions.flatMap((mission): ReadonlyArray<CatalogChange> => {
      const old = before.get(mission.code);
      const name = readableText(mission);
      if (old === undefined) return [{ kind: "mission_added", name }];
      return Equal.equals(old, mission) ? [] : [{ kind: "mission_changed", name }];
    }),
  ];
};

const itemChanges = <Row extends { readonly code: number }>(
  item: Item,
  from: ReadonlyArray<Row>,
  to: ReadonlyArray<Row>,
  nameOf: (row: Row) => string,
): ReadonlyArray<CatalogChange> => {
  const before = byCode(from);
  const after = byCode(to);
  return [
    ...from
      .filter(({ code }) => !after.has(code))
      .map((row) => ({ kind: "item_removed", item, name: nameOf(row) }) as const),
    ...to.flatMap((row): ReadonlyArray<CatalogChange> => {
      const old = before.get(row.code);
      if (old === undefined) return [{ kind: "item_added", item, name: nameOf(row) }];
      return Equal.equals(old, row) ? [] : [{ kind: "item_changed", item, name: nameOf(row) }];
    }),
  ];
};

/** Players see banners in their order. New and removed ones are changes of their own. */
const newsOrderChange = (from: GameCatalog, to: GameCatalog): ReadonlyArray<CatalogChange> => {
  const [before, after] = [byCode(from.news), byCode(to.news)];
  const order = from.news.filter(({ code }) => after.has(code));
  const next = to.news.filter(({ code }) => before.has(code));
  return next.every(({ code }, index) => order[index]?.code === code)
    ? []
    : [{ kind: "news_order", names: to.news.map(({ name }) => name) }];
};

/** What players would notice. Published things stay, because players can own the cards. */
export const findCatalogChanges = (
  from: GameCatalog,
  to: GameCatalog,
): ReadonlyArray<CatalogChange> => {
  const artists = byCode(from.artists);
  const edges = byCode(from.edges);
  return [
    ...groupChanges(from, to),
    ...themeChanges(from, to),
    ...songChanges(from, to),
    ...changedEvents(from, to),
    ...missionChanges(from, to),
    ...itemChanges("wallpaper", from.wallpapers, to.wallpapers, ({ name }) => name),
    ...itemChanges("profile_set", from.profileSets, to.profileSets, ({ name }) => name),
    ...itemChanges("artist_pack", from.artistPacks, to.artistPacks, ({ name }) => name),
    ...itemChanges("bundle", from.bundles, to.bundles, ({ name }) => name.english),
    ...itemChanges("news", from.news, to.news, ({ name }) => name),
    ...newsOrderChange(from, to),
    ...to.artists
      .filter((artist) => !isSameArtist(artists.get(artist.code) ?? artist, artist))
      .map(({ name }) => ({ kind: "artist_changed", name }) as const),
    ...to.edges
      .filter((edge) => !isSameEdges(edges.get(edge.code) ?? edge, edge))
      .map(({ name }) => ({ kind: "edges_changed", name }) as const),
  ];
};
