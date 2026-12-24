import { Effect, Schema } from "effect";
import { GameEvent } from "./events.ts";
import { GRADE_LETTERS } from "./grades.ts";
import { KoreanDay } from "./koreanDays.ts";
import { RegularMission } from "./missions.ts";
import { NewsBanner } from "./news.ts";
import { ORIGINAL_MISSIONS } from "./regularMissions.ts";
import { ArtistPack, Bundle, ProfileSet, Wallpaper } from "./storeItems.ts";

export { GRADE_LETTERS, type GradeLetter } from "./grades.ts";

/** Where a picture is, below the address the game downloads its files from. */
const PicturePath = Schema.String;

/** A person. One artist can be a member of several groups. */
export const Artist = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  /** Dates are like 1999-10-20. The game shows them on the artist's profile. */
  birthday: Schema.NullOr(Schema.String),
  debutedOn: Schema.NullOr(Schema.String),
  debutAlbum: Schema.NullOr(Schema.String),
});
export type Artist = typeof Artist.Type;

/** An artist's place in one group. The game gives them another number in every group. */
export const Member = Schema.Struct({
  code: Schema.Int,
  artist: Schema.Int,
  /** The name as white lettering. */
  lettering: PicturePath,
  portrait: PicturePath,
  /** Shown where the player has no card of this member. */
  smallPlaceholder: PicturePath,
  largePlaceholder: PicturePath,
});
export type Member = typeof Member.Type;

/** How an album looks in the list of songs. */
export const AlbumLook = Schema.Struct({
  picture: PicturePath,
  /** The place in the list and the text on it, like #1c3f43. */
  colour: Schema.String,
  textColour: Schema.String,
});
export type AlbumLook = typeof AlbumLook.Type;

/**
 * What the game calls a group is one album with the artists on it. Its cards are played in its songs, and a deck has
 * one place for each member. A solo artist is a group too, which has the same artist several times.
 */
export const Group = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  emblem: PicturePath,
  /** The wide picture in the card book. */
  cover: PicturePath,
  /** The picture behind the notes of its songs. */
  background: PicturePath,
  /** Null for a group whose songs already have a look in the game's files, or that has none yet. */
  album: Schema.NullOr(AlbumLook).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  /** In the order the game shows them. */
  members: Schema.Array(Member),
});
export type Group = typeof Group.Type;

/** The borders around the cards of a theme. They also show the grade. */
export const CardEdges = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  /** The game adds a size to these paths before it asks for the picture. */
  pictures: Schema.Record(Schema.Literals(GRADE_LETTERS), PicturePath),
});
export type CardEdges = typeof CardEdges.Type;

export const CardDesign = Schema.Struct({
  code: Schema.Int,
  member: Schema.Int,
  isPrism: Schema.Boolean,
  small: PicturePath,
  large: PicturePath,
});
export type CardDesign = typeof CardDesign.Type;

export const Theme = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  group: Schema.Int,
  edges: Schema.Int,
  /** The name as white lettering, which the game puts on cards. */
  smallName: PicturePath,
  largeName: PicturePath,
  cards: Schema.Array(CardDesign),
});
export type Theme = typeof Theme.Type;

/** Themes that come out together, known by the code of the first one. Only solo artists ever had two at once. */
export const Release = Schema.Struct({
  id: Schema.Int,
  /** Cards of limited themes are only in limited packs, on the days of the schedule. All others are in every pack. */
  isLimited: Schema.Boolean,
  /** The game's old offers for a pack of ten and a single card, which have the right pictures and texts. */
  tenOffer: Schema.NullOr(Schema.Int),
  oneOffer: Schema.NullOr(Schema.Int),
  /** What the shop shows without old offers. The panel draws them while publishing. */
  tenPicture: Schema.NullOr(PicturePath),
  onePicture: Schema.NullOr(PicturePath),
  backdrop: Schema.NullOr(PicturePath),
  /** In milliseconds, or null for the regular themes of the original game, where nobody knows. */
  releasedAt: Schema.NullOr(Schema.Finite),
  themes: Schema.Array(Theme),
});
export type Release = typeof Release.Type;

/** The game's own numbers for them, in this order. */
export const GENRES = [
  "Dance",
  "Ballad",
  "Pop",
  "R&B",
  "Soul",
  "Hip-hop",
  "Electronica",
  "Jazz",
  "Rap",
  "Rock",
  "Metal",
  "Folk",
] as const;

/** Where a file of a song is, below the address the game downloads its files from. */
const SongPath = Schema.String;

/** What players hear and play. The numbers are counted from the charts when they are uploaded. */
export const Recording = Schema.Struct({
  audio: SongPath,
  preview: SongPath,
  easy: SongPath,
  normal: SongPath,
  hard: SongPath,
  seconds: Schema.Finite,
  easyNotes: Schema.Int,
  normalNotes: Schema.Int,
  hardNotes: Schema.Int,
});
export type Recording = typeof Recording.Type;

/** A song from the panel, or one of the original game that got a new recording there. */
export const SongDetails = Schema.Struct({
  trackNumber: Schema.Int,
  releasedOn: KoreanDay,
  /** Places in GENRES. */
  genre: Schema.Int,
  ...Recording.fields,
});
export type SongDetails = typeof SongDetails.Type;

/** The cards of a group are played in its songs. */
export const Song = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  group: Schema.Int,
  /** Hidden songs stay in the game, because players have records for them, but are not in the list. */
  isHidden: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
  /** Null for songs that are still as in the game's files. */
  details: Schema.NullOr(SongDetails).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
});
export type Song = typeof Song.Type;

/**
 * Everything players can collect, the songs they play it in, events, missions, news and what else the shop sells. Each
 * publication keeps a copy of it.
 */
export const GameCatalog = Schema.Struct({
  artists: Schema.Array(Artist),
  groups: Schema.Array(Group),
  edges: Schema.Array(CardEdges),
  releases: Schema.Array(Release),
  songs: Schema.Array(Song),
  /** In a publication only the ones that its schedule names. */
  events: Schema.Array(GameEvent).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  /** The daily and weekly ones, in the order the game shows them. */
  missions: Schema.Array(RegularMission).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(ORIGINAL_MISSIONS)),
  ),
  wallpapers: Schema.Array(Wallpaper).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  profileSets: Schema.Array(ProfileSet).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  artistPacks: Schema.Array(ArtistPack).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  /** Also the ones that are over, so that the game does not have to load its texts again without them. */
  bundles: Schema.Array(Bundle).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  /** In the order the lobby shows them. */
  news: Schema.Array(NewsBanner).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
});
export type GameCatalog = typeof GameCatalog.Type;

/**
 * The first number for groups, members, themes and cards from the admin panel, above all in the game's files. The game
 * stores them as whole numbers of 32 bits.
 */
export const FIRST_NEW_CODE = 50_001;

/** The game stores the number of card edges in 16 bits, so it cannot pass 32,767. */
export const FIRST_NEW_EDGES = 1_001;

/** The game stores the number of a song in 16 bits too. The original ones end at 24,002. */
export const SONG_CODES = { first: 30_001, last: 32_767 };

/** The game's own rules for decks have no bonus for fewer or more cards than this. */
export const GROUP_SIZE = { smallest: 3, largest: 12 };

/** A solo artist has one card for each of these. */
export const SOLO_POSITIONS = ["Vocal", "Dance", "Rhythm"] as const;
export type SoloPosition = (typeof SOLO_POSITIONS)[number];

export const isSolo = ({ members }: Pick<Group, "members">): boolean =>
  new Set(members.map(({ artist }) => artist)).size === 1;

export const themesIn = ({ releases }: Pick<GameCatalog, "releases">): ReadonlyArray<Theme> =>
  releases.flatMap(({ themes }) => themes);

/** The first normal card of each member in a regular theme, which every player can get. */
export const firstRegularCards = (
  releases: ReadonlyArray<Release>,
): ReadonlyMap<number, number> => {
  const found = new Map<number, number>();
  for (const { isLimited, themes } of releases) {
    if (isLimited) continue;
    for (const { member, isPrism, code } of themes.flatMap(({ cards }) => cards)) {
      if (!isPrism && !found.has(member)) found.set(member, code);
    }
  }
  return found;
};

/** What the game writes behind the name of a solo artist, to tell their cards apart. */
export const soloPositionOf = (
  group: Pick<Group, "members">,
  index: number,
): SoloPosition | undefined => (isSolo(group) ? SOLO_POSITIONS[index] : undefined);

/** The names of a group's members, as on their cards. */
export const memberNames = (
  group: Pick<Group, "members">,
  artists: ReadonlyMap<number, Artist>,
): ReadonlyMap<number, string> =>
  new Map(
    group.members.map(({ code, artist }, index) => {
      const name = artists.get(artist)?.name ?? "Unknown";
      const position = soloPositionOf(group, index);
      return [code, position === undefined ? name : `${name} ${position}`];
    }),
  );
