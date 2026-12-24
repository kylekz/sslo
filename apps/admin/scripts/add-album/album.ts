import { GENRES } from "@sslo/content/catalog";
import { KoreanDay } from "@sslo/content/koreanDays";
import { Schema } from "effect";

/** What custom/<folder>/album.json says about an album. */
export const Album = Schema.Struct({
  /** The group in the panel. Every album is one. */
  name: Schema.NonEmptyString,
  /** In the order of the deck. A single one makes a solo album. */
  artists: Schema.NonEmptyArray(Schema.String),
  /** The regular theme with the cards. */
  theme: Schema.NonEmptyString,
  /** Behind its songs in the list. Without one, the strongest colour of the album picture. */
  colour: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/))),
  songs: Schema.Array(
    Schema.Struct({
      /** The folder below content/songs that make.ts wrote. */
      files: Schema.NonEmptyString,
      title: Schema.NonEmptyString,
      trackNumber: Schema.Int,
      releasedOn: KoreanDay,
      genre: Schema.Literals(GENRES),
    }),
  ),
});
export type Album = typeof Album.Type;

/** The folders with the photos, in the order of the deck. Solo artists have three cards, one for each position. */
export const placesOf = ({ artists }: Album): ReadonlyArray<string> =>
  artists.length === 1
    ? ["vocal", "dance", "rhythm"]
    : artists.map((artist) => artist.toLowerCase().replaceAll(" ", ""));

/** The files make.ts writes for a song. */
export const songFiles = (song: string) => {
  const path = `content/songs/${song}/${song}`;
  return {
    audio: `${path}.ogg`,
    preview: `${path}_preview.ogg`,
    easy: `${path}_4.seq`,
    normal: `${path}_7.seq`,
    hard: `${path}_13.seq`,
  };
};

/** Every file of an album, from the root of the repository. */
export const filesOf = (folder: string, album: Album) => {
  const at = `custom/${folder}`;
  return {
    emblem: `${at}/group/emblem.png`,
    cover: `${at}/group/cover.jpg`,
    album: `${at}/group/album.jpg`,
    border: `${at}/border/border.png`,
    members: placesOf(album).map((place) => ({
      card: `${at}/${place}/card.jpg`,
      portrait: `${at}/${place}/portrait.jpg`,
    })),
    songs: album.songs.map(({ files }) => songFiles(files)),
  };
};
