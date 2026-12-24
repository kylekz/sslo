/** The files of a song that the game downloads: what is heard, and the notes of each level. */
export const SONG_FILES = ["audio", "preview", "easy", "normal", "hard"] as const;
export type SongFile = (typeof SONG_FILES)[number];

/** Where an uploaded file is, below the address the game downloads its files from. */
export const songFilePath = (name: string): string => `/custom/${name}`;

/** The name of an uploaded file, which is a hash of its content and an ending. */
export const songFileName = (path: string): string | undefined =>
  /^\/custom\/([0-9a-f]{64}\.(?:ogg|seq))$/.exec(path)?.[1];
