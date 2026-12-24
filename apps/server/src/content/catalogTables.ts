import {
  type Artist,
  type CardDesign,
  type CardEdges,
  FIRST_NEW_CODE,
  type GameCatalog,
  GRADE_LETTERS,
  type Group,
  isSolo,
  type Member,
  type Release,
  type Theme,
  themesIn,
} from "@sslo/content/catalog";
import { startOfDay } from "@sslo/content/koreanDays";
import { CARD_KINDS } from "./LiveContent.ts";
import { offerTexts } from "./shopTables.ts";
import {
  type AddressOf,
  change,
  type Columns,
  type Edit,
  NEVER,
  type Row,
  type Rows,
  textCode,
} from "./tables.ts";

/** What all things of a kind have in common in the original tables. */
const DEFAULTS = {
  member: { artistType: 1, isProfileImage: true, nameImageZoom: null, issueThemeCode: null },
  group: {
    displayStartAt: null,
    displayEndAt: null,
    emblemBuiltInResId: null,
    emblemIndex: null,
    integrateCode: null,
  },
  edges: {
    animationCount: null,
    animationTime: null,
    backgroundAnimation: null,
    backgroundImage: null,
    themePosition: null,
    // Where all edges but the basic ones have the emblem and the name of the theme
    emblemPosition: '{"x": -8,"y": -6}',
    namePosition: '{"x": -4,"y": 6}',
  },
  theme: { nameImageZoom: null, effectType: 0, specialType: null, rehearsalTheme: false },
  card: {
    cardImageLargeRemove: null,
    cardImageRemovePosition: null,
    zoomUpCardImage: null,
    zoomUpCardVideo: null,
    zoomUpCardVideoDes: null,
    zoomUpCardVideoPreview: null,
    zoomUpCardVideoSound: null,
    zoomUpCardVideoUnlock: null,
    intensifyPercentage: 0,
    material: 0,
    prism: null,
    selectStartAt: null,
  },
} satisfies Record<string, Columns>;

/** New groups and themes come after the original ones. The game stores the place in 16 bits. */
const newPlace = (code: number): number => 1_000 + code - FIRST_NEW_CODE;

const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>) =>
  new Map(rows.map((row) => [row.code, row]));

/** Makes the new version of a row, or a whole row for something that is not in the game's files. */
type Put = (row: Row | undefined) => Row;

const putRows =
  (
    puts: ReadonlyArray<readonly [code: number, put: Put]>,
    removed: ReadonlySet<number> = new Set(),
  ) =>
  (rows: Rows): Rows => {
    const known = new Set(rows.map(({ code }) => code));
    const byRow = new Map(puts);
    return [
      ...rows
        .filter(({ code }) => !removed.has(code))
        .map((row) => byRow.get(row.code)?.(row) ?? row),
      ...puts.flatMap(([code, put]) => (known.has(code) ? [] : [put(undefined)])),
    ];
  };

const isSameArtist = (one: Artist, other: Artist | undefined): boolean =>
  one.name === other?.name &&
  one.birthday === other.birthday &&
  one.debutedOn === other.debutedOn &&
  one.debutAlbum === other.debutAlbum;

/** Where a member's row has the name and dates of the artist. */
const PROFILE_COLUMNS = new Set([
  "localeName",
  "birthday",
  "debut",
  "debutAlbum",
  "bonusBirthday",
  "bonusBirthdayUse",
]);

/** The game needs a text for every line of a profile. */
const UNKNOWN = "-";

/**
 * Puts what players can collect into the game's tables. Everything that is still as in the original game keeps its row,
 * so nobody has to download it again. `people` and `groupRows` are the original tables of members and groups.
 */
export const catalogEdits = (
  original: GameCatalog,
  now: GameCatalog,
  { people, groupRows }: { readonly people: Rows; readonly groupRows: Rows },
  addressOf: AddressOf,
): ReadonlyArray<Edit> => {
  const originalArtists = byCode(original.artists);
  const originalGroups = byCode(original.groups);
  const originalMembers = byCode(original.groups.flatMap(({ members }) => members));
  const originalThemes = byCode(themesIn(original));
  const originalCards = byCode(themesIn(original).flatMap(({ cards }) => cards));
  const originalEdges = byCode(original.edges);
  const originalSongs = byCode(original.songs);
  const artists = byCode(now.artists);

  const newProfiles = now.artists.filter(
    (artist) => !isSameArtist(artist, originalArtists.get(artist.code)),
  );
  const newGroupNames = now.groups.filter(
    ({ code, name }) => originalGroups.get(code)?.name !== name,
  );
  const newThemeNames = themesIn(now).filter(
    ({ code, name }) => originalThemes.get(code)?.name !== name,
  );
  const texts = new Map([
    ...newProfiles.flatMap(({ code, name, birthday, debutedOn, debutAlbum }) =>
      [name, birthday, debutedOn, debutAlbum].map(
        (text, index) => [textCode("artist", code, index), text ?? UNKNOWN] as const,
      ),
    ),
    ...newGroupNames.map(({ code, name }) => [textCode("group", code), name] as const),
    ...newThemeNames.map(({ code, name }) => [textCode("theme", code), name] as const),
    ...now.releases
      .filter(({ isLimited, tenOffer }) => isLimited && tenOffer === null)
      .flatMap(offerTexts),
  ]);

  /** The column with a picture, unless it is still the original one. */
  const picture = (column: string, path: string, originalPath: string | undefined): Columns =>
    path === originalPath ? {} : { [column]: addressOf(path) };

  /** Columns that show a name, unless it is still the original one. */
  const nameIn = (columns: ReadonlyArray<string>, text: number): Columns =>
    texts.has(text) ? Object.fromEntries(columns.map((column) => [column, text])) : {};

  /** An artist's name and dates. Unchanged ones are copied from any group they were in. */
  const profileOf = ({ code, birthday }: Artist): Columns => {
    const known = Array.from(originalMembers.values()).find(({ artist }) => artist === code);
    const row = people.find((person) => person.code === known?.code);
    if (row === undefined || texts.has(textCode("artist", code))) {
      return {
        localeName: textCode("artist", code, 0),
        birthday: textCode("artist", code, 1),
        debut: textCode("artist", code, 2),
        debutAlbum: textCode("artist", code, 3),
        bonusBirthday: birthday === null ? null : startOfDay(birthday),
        bonusBirthdayUse: birthday !== null,
      };
    }
    return Object.fromEntries(
      Object.entries(row).filter(([column]) => PROFILE_COLUMNS.has(column)),
    );
  };

  const putMember =
    (member: Member, group: Group, index: number): Put =>
    (row) => {
      const before = originalMembers.get(member.code);
      const artist = artists.get(member.artist);
      const isSamePerson =
        before?.artist === member.artist && !texts.has(textCode("artist", member.artist));
      const profile = artist === undefined || isSamePerson ? {} : profileOf(artist);
      const columns = {
        ...profile,
        ...picture("nameImage", member.lettering, before?.lettering),
        ...picture("profileImage", member.portrait, before?.portrait),
        ...picture("emptyImageSmall", member.smallPlaceholder, before?.smallPlaceholder),
        ...picture("emptyImageLarge", member.largePlaceholder, before?.largePlaceholder),
        orderIndex: index,
      };
      return row === undefined
        ? {
            ...DEFAULTS.member,
            ...columns,
            code: member.code,
            group: group.code,
            position: isSolo(group) ? index : null,
            analyticsData: `${group.name}_${artist?.name}`,
          }
        : change(row, columns);
    };

  const putGroup =
    (group: Group): Put =>
    (row) => {
      const before = originalGroups.get(group.code);
      const columns = {
        ...nameIn(
          ["localeName", "cardLocaleName", "profileGroupName"],
          textCode("group", group.code),
        ),
        ...picture("emblemImage", group.emblem, before?.emblem),
        ...picture("bestCardbookImage", group.cover, before?.cover),
        // A deck has one place for each member
        equipableSlot: group.members.length,
      };
      return row === undefined
        ? {
            ...DEFAULTS.group,
            ...columns,
            code: group.code,
            groupType: isSolo(group) ? 0 : 1,
            orderIndex: newPlace(group.code),
            secondOrderIndex: newPlace(group.code),
            analyticsData: group.name,
          }
        : change(row, columns);
    };

  const putEdges =
    ({ code, pictures }: CardEdges): Put =>
    (row) => {
      const before = originalEdges.get(code)?.pictures;
      const columns = Object.fromEntries(
        GRADE_LETTERS.flatMap((grade) =>
          Object.entries(picture(`grade${grade}`, pictures[grade], before?.[grade])),
        ),
      );
      return row === undefined ? { ...DEFAULTS.edges, ...columns, code } : change(row, columns);
    };

  const putTheme =
    (theme: Theme, { isLimited }: Release): Put =>
    (row) => {
      const before = originalThemes.get(theme.code);
      const columns = {
        ...nameIn(["localeName"], textCode("theme", theme.code)),
        ...picture("nameImageSmall", theme.smallName, before?.smallName),
        ...picture("nameImageLarge", theme.largeName, before?.largeName),
        themeTypeCode: theme.edges,
      };
      return row === undefined
        ? {
            ...DEFAULTS.theme,
            ...columns,
            code: theme.code,
            limitedType: isLimited ? 1 : 0,
            themePercentage: CARD_KINDS[isLimited ? "limited" : "regular"].themePercentage,
            selectRate: isLimited ? 0 : 1,
            cardbookMarkCode: isLimited ? "[901]" : "[904]",
            orderIndex: newPlace(theme.code),
            analyticsData: theme.name,
          }
        : change(row, columns);
    };

  const putCard =
    (card: CardDesign, theme: Theme, { isLimited, releasedAt }: Release): Put =>
    (row) => {
      const before = originalCards.get(card.code);
      const columns = {
        ...picture("cardImageSmall", card.small, before?.small),
        ...picture("cardImageLarge", card.large, before?.large),
        // Both change when the theme moves to another group
        groupID: theme.group,
        artistID: card.member,
      };
      return row === undefined
        ? {
            ...DEFAULTS.card,
            ...columns,
            code: card.code,
            theme: theme.code,
            type: card.isPrism ? 1 : 0,
            percentage: CARD_KINDS[isLimited ? "limited" : "regular"].percentage,
            isSelect: !isLimited,
            myStoreAppear: !isLimited,
            sellStartAt: isLimited ? releasedAt : null,
            sellEndAt: isLimited ? NEVER : null,
          }
        : change(row, columns);
    };

  const groups = byCode(now.groups);
  const songs = byCode(now.songs);
  /** Songs know the name, the members and the background of their group. */
  const editSong = (row: Row): Row => {
    const before = originalSongs.get(row.code);
    const group = groups.get(songs.get(row.code)?.group ?? 0);
    if (group === undefined || before === undefined) return row;
    const originalGroup = group.code === before.group ? originalGroups.get(group.code) : undefined;
    const look = {
      ...nameIn(["localeDisplayGroupName"], textCode("group", group.code)),
      ...picture("image", group.background, originalGroup?.background),
    };
    if (group.members.length === originalGroup?.members.length) return change(row, look);
    const groupRow = groupRows.find(({ code }) => code === group.code);
    return change(row, {
      groupData: group.code,
      artistCode: JSON.stringify(group.members.map(({ code }) => code)),
      localeDisplayGroupName: groupRow?.localeName ?? null,
      ...look,
    });
  };

  const cardsNow = new Set(themesIn(now).flatMap(({ cards }) => cards.map(({ code }) => code)));
  const releasedThemes = now.releases.flatMap((release) =>
    release.themes.map((theme) => ({ theme, release })),
  );
  return [
    {
      table: "atd",
      edit: putRows(
        now.groups.flatMap((group) =>
          group.members.map((member, index) => [member.code, putMember(member, group, index)]),
        ),
      ),
    },
    { table: "grd", edit: putRows(now.groups.map((group) => [group.code, putGroup(group)])) },
    { table: "ttd", edit: putRows(now.edges.map((edges) => [edges.code, putEdges(edges)])) },
    {
      table: "tmd",
      edit: putRows(
        releasedThemes.map(({ theme, release }) => [theme.code, putTheme(theme, release)]),
      ),
    },
    {
      table: "cdd",
      edit: putRows(
        releasedThemes.flatMap(({ theme, release }) =>
          theme.cards.map((card) => [card.code, putCard(card, theme, release)]),
        ),
        new Set(originalCards.keys()).difference(cardsNow),
      ),
    },
    { table: "msd", edit: (rows) => rows.map(editSong) },
    {
      table: "lcd",
      edit: (rows) => {
        // The same text in every language, because the panel only asks for one
        const languages = Object.keys(rows[0] ?? {}).filter((column) => column !== "code");
        const added = Array.from(texts, ([code, text]) => ({
          ...Object.fromEntries(languages.map((language) => [language, text])),
          code,
        }));
        return [...rows, ...added];
      },
    },
  ];
};
