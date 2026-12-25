import { Console, Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { resolve } from "node:path";
import { attempt } from "../shell.ts";

const folder = Argument.String("folder").pipe(Argument.withDescription("A folder in custom/"));

const isPublishingFlag = Flag.Boolean("publish").pipe(
  Flag.withDefault(false),
  Flag.withDescription("Publish the draft afterwards, with everything in it"),
);

const addAlbum = Command.make(
  "add",
  {
    folders: folder.pipe(Argument.variadic({ min: 1 })),
    isPublishing: isPublishingFlag,
    isReplacingSongs: Flag.Boolean("replace-songs").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Also songs that may have been corrected in the panel"),
    ),
  },
  ({ folders, ...options }) =>
    attempt(async () =>
      (await import("@sslo/admin/scripts/add-album")).addAlbums(folders, options),
    ),
).pipe(Command.withDescription("Bring albums into the admin panel, or up to date there"));

const showBorder = Command.make("border", { folder }, (options) =>
  attempt(async () =>
    (await import("@sslo/admin/scripts/preview-border")).previewBorder(options.folder),
  ),
).pipe(Command.withDescription("Export the border of an album and show it on cards"));

export const album = Command.make("album").pipe(
  Command.withDescription("Albums we made, see docs/new-content.md"),
  Command.withSubcommands([addAlbum, showBorder]),
);

const addTheme = Command.make(
  "add",
  { folder, isPublishing: isPublishingFlag },
  ({ folder: name, ...options }) =>
    attempt(async () => (await import("@sslo/admin/scripts/add-theme")).addTheme(name, options)),
).pipe(Command.withDescription("Bring a limited theme into the admin panel, and put it on sale"));

export const theme = Command.make("theme").pipe(
  Command.withDescription("Limited themes we made, see docs/new-content.md"),
  Command.withSubcommands([addTheme]),
);

const addEvent = Command.make(
  "add",
  { folder, isPublishing: isPublishingFlag },
  ({ folder: name, ...options }) =>
    attempt(async () => (await import("@sslo/admin/scripts/add-event")).addEvent(name, options)),
).pipe(Command.withDescription("Bring an event into the admin panel, with its dates"));

export const event = Command.make("event").pipe(
  Command.withDescription("Events we made, see docs/new-content.md"),
  Command.withSubcommands([addEvent]),
);

const addWallpapers = Command.make(
  "add",
  { folder, isPublishing: isPublishingFlag },
  ({ folder: name, ...options }) =>
    attempt(async () =>
      (await import("@sslo/admin/scripts/add-wallpapers")).addWallpapers(name, options),
    ),
).pipe(Command.withDescription("Bring wallpapers and their offers into the admin panel"));

export const wallpaper = Command.make("wallpaper").pipe(
  Command.withDescription("Wallpapers for the lobby, see docs/new-content.md"),
  Command.withSubcommands([addWallpapers]),
);

const source = Argument.File("song.flac", { mustExist: true }).pipe(
  Argument.withDescription("The full song"),
);
const songName = Argument.String("name").pipe(
  Argument.withDescription("Its folder in custom/songs, such as artms_birth"),
  Argument.filter(
    (name) => /^[a-z0-9_]+$/.test(name),
    () => "only small letters, numbers and _",
  ),
);

const makeSong = Command.make(
  "make",
  {
    source,
    name: songName,
    bpm: Flag.Finite("bpm").pipe(
      Flag.optional,
      Flag.withDescription("The speed, if it was not found correctly"),
    ),
    beats: Flag.Finite("beats").pipe(
      Flag.withDefault(0),
      Flag.withDescription("Move the start of the bars by some beats, which can be parts of one"),
    ),
    skip: Flag.Int("skip").pipe(
      Flag.withDefault(0),
      Flag.withDescription("Bars to leave out at the start, such as a long intro"),
    ),
    bars: Flag.Int("bars").pipe(Flag.optional, Flag.withDescription("How much of the song to use")),
    amount: Flag.Finite("amount").pipe(
      Flag.withDefault(1),
      Flag.withDescription("More or fewer notes than an original beatmap would have"),
    ),
    swing: Flag.Literals("swing", ["none", "eighths", "sixteenths"]).pipe(
      Flag.withDefault("none"),
      Flag.withDescription("Which off-beats come late, as in a shuffle, so that notes do too"),
    ),
  },
  (options) =>
    attempt(async () =>
      (await import("@sslo/toolkit/songs/make")).makeSong({
        ...options,
        source: resolve(options.source),
        bpm: Option.getOrUndefined(options.bpm),
        bars: Option.getOrUndefined(options.bars),
      }),
    ),
).pipe(Command.withDescription("Cut a song and make its first beatmaps"));

const cutSong = Command.make("cut", { name: songName, source }, (options) =>
  attempt(async () =>
    (await import("@sslo/toolkit/songs/make")).cutAgain(options.name, resolve(options.source)),
  ),
).pipe(
  Command.withDescription("Cut your own copy of a song to fit the beatmaps that we already have"),
);

const learn = Command.make(
  "learn",
  {
    isTrial: Flag.Boolean("trial").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Compare with original beatmaps it did not learn from. Saves nothing"),
    ),
  },
  ({ isTrial }) =>
    attempt(async () => {
      const { learnFromOriginals, tryModel } = await import("@sslo/toolkit/songs/learn");
      await (isTrial ? tryModel : learnFromOriginals)();
    }),
).pipe(Command.withDescription("Learn from the original beatmaps where notes go"));

const check = Command.make("check", {}, () =>
  attempt(async () => (await import("@sslo/toolkit/songs/check")).checkFormat()),
).pipe(Command.withDescription("Prove that we write beatmaps exactly like the original studio"));

const fit = Command.make(
  "fit",
  {
    names: songName.pipe(Argument.variadic()),
    isOriginal: Flag.Boolean("originals").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Measure the original songs instead, which ours are compared with"),
    ),
  },
  ({ names, isOriginal }) =>
    attempt(async () => {
      const { checkOriginals, checkOurs } = await import("@sslo/toolkit/songs/fit");
      return isOriginal ? checkOriginals() : checkOurs(names);
    }).pipe(Effect.flatMap(Console.log)),
).pipe(Command.withDescription("Check whether the notes and bars of our songs fit their music"));

const showSong = Command.make(
  "show",
  { file: Argument.File("beatmap.seq", { mustExist: true }) },
  ({ file }) =>
    attempt(async () => (await import("@sslo/toolkit/songs/show")).showBeatmap(resolve(file))).pipe(
      Effect.flatMap(Console.log),
    ),
).pipe(Command.withDescription("Print what is in a beatmap file, original or ours"));

export const song = Command.make("song").pipe(
  Command.withDescription("Songs and beatmaps, see docs/songs.md"),
  Command.withSubcommands([makeSong, cutSong, fit, showSong, learn, check]),
);

const save = Command.make("save", {}, () =>
  attempt(async () => (await import("@sslo/server/scripts/save-seed")).save()).pipe(
    Effect.flatMap(Console.log),
  ),
).pipe(
  Command.withDescription(
    "Write everything published in the panel to custom/seed and content/seed",
  ),
);

export const seed = Command.make("seed").pipe(
  Command.withDescription("What new databases start with, see docs/server.md"),
  Command.withSubcommands([save]),
);
