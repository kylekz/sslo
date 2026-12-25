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
  type Song,
  SONG_CODES,
  type SongDetails,
  type Theme,
  themesIn,
} from "@sslo/content/catalog";
import { startOfDay } from "@sslo/content/koreanDays";
import { STAR_LIMITS } from "../songs/liveSongs.ts";
import { MONTHLY_RECORD_SCORE } from "../songs/scoring.ts";
import { cardOdds } from "./LiveContent.ts";
import { offerTexts } from "./shopTables.ts";
import {
  type AddressOf,
  byCode,
  change,
  type Columns,
  type Edit,
  NEVER,
  type NewText,
  type Put,
  putRows,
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
  song: {
    linkedMusic: null,
    priorMusic: null,
    composer: null,
    displayStartAt: null,
    isLocked: false,
    challengable: true,
    myrecordQualifyingScore: MONTHLY_RECORD_SCORE,
    worldrecordQualifyingScore: 3_500_000,
    ...STAR_LIMITS,
    oneStarMaxMiss: 100,
    isMusicBattle: false,
    musicBattlePatternCount: 0,
    seqMusicBattle: null,
  },
} satisfies Record<string, Columns>;

/** New groups and themes come after the original ones. The game stores the place in 16 bits. */
const newPlace = (code: number): number => 1_000 + code - FIRST_NEW_CODE;

/**
 * Where our songs are in the list, by their numbers. The newest one is the first, and all are before the original songs,
 * which have places from 0 on. An original song with a recording of ours is right after the first new song of its album.
 */
const placesOf = (songs: ReadonlyArray<Song>): ReadonlyMap<number, number> => {
  const isNew = ({ code }: Song) => code >= SONG_CODES.first;
  const firstOfAlbum = new Map<number, number>();
  for (const { code, group } of songs.filter(isNew))
    firstOfAlbum.set(group, Math.min(code, firstOfAlbum.get(group) ?? code));

  const ours = songs
    .flatMap((song) => {
      const { code, group, details } = song;
      const neighbour = details === null ? undefined : firstOfAlbum.get(group);
      if (isNew(song)) return [{ code, neighbour: code }];
      return neighbour === undefined ? [] : [{ code, neighbour }];
    })
    .sort((one, other) => other.neighbour - one.neighbour || other.code - one.code);
  return new Map(ours.map(({ code }, index) => [code, index - ours.length]));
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

/** What all songs of an album have in common. */
const LOOK_COLUMNS = new Set(["album", "albumBgColor", "albumFontColor"]);

/** The game wants the opacity at the end. */
const gameColour = (colour: string): string => `0x${colour.slice(1)}FF`;

/** The game needs a text for every line of a profile. */
const UNKNOWN = "-";

/**
 * Puts what players can collect into the game's tables. Everything that is still as in the original game keeps its row,
 * so nobody has to download it again. `people` and `groupRows` are the original tables of members and groups, and
 * `moreTexts` are for other tables, because all texts are in one.
 */
export const catalogEdits = (
  original: GameCatalog,
  now: GameCatalog,
  { people, groupRows }: { readonly people: Rows; readonly groupRows: Rows },
  moreTexts: ReadonlyArray<NewText>,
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
  const newSongNames = now.songs.filter(({ code, name }) => originalSongs.get(code)?.name !== name);
  const texts = new Map([
    ...newProfiles.flatMap(({ code, name, birthday, debutedOn, debutAlbum }) =>
      [name, birthday, debutedOn, debutAlbum].map(
        (text, index) => [textCode("artist", code, index), text ?? UNKNOWN] as const,
      ),
    ),
    ...newGroupNames.map(({ code, name }) => [textCode("group", code), name] as const),
    ...newThemeNames.map(({ code, name }) => [textCode("theme", code), name] as const),
    ...newSongNames.map(({ code, name }) => [textCode("song", code), name] as const),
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
            themePercentage: cardOdds(isLimited).themePercentage,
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
            percentage: cardOdds(isLimited).percentage,
            isSelect: !isLimited,
            myStoreAppear: !isLimited,
            sellStartAt: isLimited ? releasedAt : null,
            sellEndAt: isLimited ? NEVER : null,
          }
        : change(row, columns);
    };

  const groups = byCode(now.groups);
  const songs = byCode(now.songs);
  const places = placesOf(now.songs);
  const recordingOf = (details: SongDetails): Columns => ({
    trackNumber: details.trackNumber,
    releaseDate: startOfDay(details.releasedOn),
    musicType: `${details.genre}`,
    sound: addressOf(details.audio),
    previewSound: addressOf(details.preview),
    seqEasy: addressOf(details.easy),
    seqNormal: addressOf(details.normal),
    seqHard: addressOf(details.hard),
    easyPatternCount: details.easyNotes,
    normalPatternCount: details.normalNotes,
    hardPatternCount: details.hardNotes,
    isMultiTempo: false,
  });

  /** How the songs of an album look in the list. `rows` are the songs in the game's files. */
  const lookOf = (group: Group, rows: Rows): Columns => {
    if (group.album !== null)
      return {
        album: addressOf(group.album.picture),
        albumBgColor: gameColour(group.album.colour),
        albumFontColor: gameColour(group.album.textColour),
      };
    const sibling = rows.find(({ code }) => songs.get(code)?.group === group.code);
    return Object.fromEntries(
      Object.entries(sibling ?? {}).filter(([column]) => LOOK_COLUMNS.has(column)),
    );
  };

  /** Songs know the name, the members and the pictures of their group. */
  const putSong =
    (song: Song, group: Group, rows: Rows): Put =>
    (row) => {
      const { code, name, details, isHidden } = song;
      const place = places.get(code);
      const originalGroup =
        originalSongs.get(code)?.group === group.code ? originalGroups.get(group.code) : undefined;
      const groupName = {
        localeDisplayGroupName:
          groupRows.find((groupRow) => groupRow.code === group.code)?.localeName ?? null,
        ...nameIn(["localeDisplayGroupName"], textCode("group", group.code)),
      };
      const columns = {
        ...(group.members.length === originalGroup?.members.length
          ? nameIn(["localeDisplayGroupName"], textCode("group", group.code))
          : {
              ...groupName,
              groupData: group.code,
              artistCode: JSON.stringify(group.members.map((member) => member.code)),
            }),
        ...nameIn(["localeName"], textCode("song", code)),
        ...picture("image", group.background, originalGroup?.background),
        ...(group.album && lookOf(group, rows)),
        ...(details && recordingOf(details)),
        ...(isHidden && { isHidden }),
        ...(place !== undefined && { orderIndex: place }),
      };
      if (row !== undefined) return change(row, columns);
      const easier = rows.filter(
        ({ hardPatternCount }) => Number(hardPatternCount) <= (details?.hardNotes ?? 0),
      );
      return {
        ...DEFAULTS.song,
        ...lookOf(group, rows),
        albumName: groupName.localeDisplayGroupName,
        ...columns,
        code,
        isHidden,
        // How many bars the cards at the top stay. Groups have more of them to show
        cardRotation: isSolo(group) ? 4 : 2,
        secondOrderIndex: Math.max(0, ...easier.map((other) => Number(other.secondOrderIndex))),
        analyticsData: name,
      };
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
    {
      table: "msd",
      edit: (rows) =>
        putRows(
          now.songs.flatMap((song) => {
            const group = groups.get(song.group);
            return group === undefined ? [] : [[song.code, putSong(song, group, rows)] as const];
          }),
        )(rows),
    },
    {
      table: "lcd",
      edit: (rows) => {
        const languages = Object.keys(rows[0] ?? {}).filter((column) => column !== "code");
        const written = [
          ...Array.from(texts, ([code, text]): NewText => ({ code, text })),
          ...moreTexts,
        ];
        return putRows(
          written.map(({ code, text, korean = text }) => [
            code,
            () => ({
              ...Object.fromEntries(
                languages.map((language) => [language, language === "koKR" ? korean : text]),
              ),
              code,
            }),
          ]),
        )(rows);
      },
    },
  ];
};
