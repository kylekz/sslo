import type { Admin } from "@sslo/auth/AdminSessions";
import { countNotes, type Level, LEVELS } from "@sslo/beatmaps/chart";
import { isSameSong, readChart, secondsOfAudio, secondsOfChart } from "@sslo/beatmaps/recording";
import {
  type AlbumLook,
  type Recording,
  type Song,
  SONG_CODES,
  type SongDetails,
} from "@sslo/content/catalog";
import { songFileName, songFilePath } from "@sslo/content/songFiles";
import { Database } from "@sslo/database/Database";
import { groups, songDetails, songFiles, songs } from "@sslo/database/schema";
import { eq, max } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { GameTables } from "./gameTables.server";
import { addressOf, Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

export type SongFacts = {
  readonly name: string;
  readonly trackNumber: number;
  readonly releasedOn: string;
  /** The place in GENRES. */
  readonly genre: number;
};

export type ChartFiles = Readonly<Record<Level, Uint8Array>>;
export type SongUpload = ChartFiles & {
  readonly audio: Uint8Array;
  readonly preview: Uint8Array;
};

/** About twice what a song of the original game needs. */
const LARGEST = { audio: 5_000_000, preview: 1_000_000, chart: 200_000 };
/** Original previews have 12 seconds, and one has 20. */
const LONGEST_PREVIEW = 30;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const log = yield* ActivityLog;
  const pictures = yield* Pictures;
  const { originalSongs, gameFile } = yield* GameTables;

  /** What is known about a song now, from the panel or from the game's files. */
  const detailsOf = ({ code, details }: Pick<Song, "code" | "details">): SongDetails | undefined =>
    details ?? originalSongs.get(code)?.details;

  const list = Effect.fn("SongLibrary.list")(function* () {
    const { live, draft: catalog } = yield* draft.catalogs;
    const isLive = new Set(live.songs.map(({ code }) => code));
    const names = new Map(catalog.groups.map(({ code, name }) => [code, name]));
    return catalog.songs
      .map((song) => {
        const details = detailsOf(song);
        return {
          code: song.code,
          name: song.name,
          group: { code: song.group, name: names.get(song.group) ?? "Unknown" },
          seconds: details?.seconds ?? 0,
          notes: LEVELS.map((level) => details?.[`${level}Notes`] ?? 0),
          isHidden: song.isHidden,
          isLive: isLive.has(song.code),
          /** Whether the panel has its own recording of it. */
          isOurs: song.details !== null,
        };
      })
      .toReversed();
  });

  const find = Effect.fn("SongLibrary.find")(function* (code: number) {
    const { live, draft: catalog } = yield* draft.catalogs;
    const song = catalog.songs.find((candidate) => candidate.code === code);
    const group = catalog.groups.find((candidate) => candidate.code === song?.group);
    if (song === undefined || group === undefined) return undefined;
    const details = detailsOf(song);
    const sibling = catalog.songs.find(
      (other) => other.group === group.code && originalSongs.has(other.code),
    );
    const original = sibling && originalSongs.get(sibling.code)?.look;
    const look: AlbumLook | null = group.album ?? original ?? null;
    return {
      code,
      name: song.name,
      isHidden: song.isHidden,
      isLive: live.songs.some((other) => other.code === code),
      isOurs: song.details !== null,
      details: details ?? null,
      group: {
        code: group.code,
        name: group.name,
        look: look && { ...look, picture: addressOf(look.picture) },
      },
    };
  });

  /** Checks the files and counts what the game needs to know. All five have to belong to the same song. */
  const inspect = Effect.fnUntraced(function* (charts: ChartFiles, audioSeconds: number) {
    const read = LEVELS.map((level) =>
      charts[level].length > LARGEST.chart ? undefined : readChart(charts[level], level),
    );
    const [easy, normal, hard] = read;
    if (easy === undefined || normal === undefined || hard === undefined)
      return yield* new Refused({ reason: "unusable_chart" });
    if (![easy, normal, hard].every((chart) => isSameSong(audioSeconds, chart)))
      return yield* new Refused({ reason: "other_song" });
    return {
      seconds: Math.min(...[easy, normal, hard].map(secondsOfChart)),
      easyNotes: countNotes(easy.notes),
      normalNotes: countNotes(normal.notes),
      hardNotes: countNotes(hard.notes),
    };
  });

  const store = Effect.fnUntraced(function* (content: Uint8Array, ending: "ogg" | "seq") {
    const name = `${new Bun.CryptoHasher("sha256").update(content).digest("hex")}.${ending}`;
    yield* db
      .insert(songFiles)
      .values({ name, content: Buffer.from(content) })
      .onConflictDoNothing()
      .pipe(Effect.orDie);
    return songFilePath(name);
  });

  const storeCharts = (charts: ChartFiles) =>
    Effect.all({
      easy: store(charts.easy, "seq"),
      normal: store(charts.normal, "seq"),
      hard: store(charts.hard, "seq"),
    });

  const record = Effect.fnUntraced(function* (upload: SongUpload) {
    const seconds = secondsOfAudio(upload.audio);
    const previewSeconds = secondsOfAudio(upload.preview);
    if (
      seconds === undefined ||
      previewSeconds === undefined ||
      previewSeconds > LONGEST_PREVIEW ||
      upload.audio.length > LARGEST.audio ||
      upload.preview.length > LARGEST.preview
    )
      return yield* new Refused({ reason: "unusable_audio" });
    const counted = yield* inspect(upload, seconds);
    return {
      audio: yield* store(upload.audio, "ogg"),
      preview: yield* store(upload.preview, "ogg"),
      ...(yield* storeCharts(upload)),
      ...counted,
    } satisfies Recording;
  });

  const logged = (admin: Admin, change: "created" | "changed" | "deleted", name: string) =>
    log.record(admin, { kind: "catalog_changed", subject: "song", change, name });

  const create = Effect.fn("SongLibrary.create")(
    (admin: Admin, { name, ...facts }: SongFacts, group: number, upload: SongUpload) =>
      draft.change(
        Effect.gen(function* () {
          const [last] = yield* db
            .select({ code: max(songs.code) })
            .from(songs)
            .pipe(Effect.orDie);
          const code = Math.max((last?.code ?? 0) + 1, SONG_CODES.first);
          if (code > SONG_CODES.last) return yield* Effect.die("there are no song numbers left");
          const recording = yield* record(upload);
          yield* db.insert(songs).values({ code, name, groupCode: group }).pipe(Effect.orDie);
          yield* db
            .insert(songDetails)
            .values({ songCode: code, ...facts, ...recording })
            .pipe(Effect.orDie);
          yield* logged(admin, "created", name);
          return code;
        }),
      ),
  );

  /** Finds a song in the draft, with everything that is known about it. */
  const load = Effect.fnUntraced(function* (code: number) {
    const { draft: catalog } = yield* draft.catalogs;
    const song = catalog.songs.find((candidate) => candidate.code === code);
    const details = song && detailsOf(song);
    if (song === undefined || details === undefined) return yield* Effect.die("no such song");
    return { song, details };
  });

  const put = (code: number, details: SongDetails) =>
    db
      .insert(songDetails)
      .values({ songCode: code, ...details })
      .onConflictDoUpdate({ target: songDetails.songCode, set: details })
      .pipe(Effect.orDie);

  const changeFacts = Effect.fn("SongLibrary.changeFacts")(
    (admin: Admin, code: number, { name, ...facts }: SongFacts) =>
      draft.change(
        Effect.gen(function* () {
          const { details } = yield* load(code);
          yield* put(code, { ...details, ...facts });
          yield* db.update(songs).set({ name }).where(eq(songs.code, code)).pipe(Effect.orDie);
          yield* logged(admin, "changed", name);
        }),
      ),
  );

  /** Replaces the audio and all charts, also of a song of the original game. */
  const putRecording = Effect.fn("SongLibrary.putRecording")(
    (admin: Admin, code: number, upload: SongUpload) =>
      draft.change(
        Effect.gen(function* () {
          const { song, details } = yield* load(code);
          yield* put(code, { ...details, ...(yield* record(upload)) });
          yield* logged(admin, "changed", song.name);
        }),
      ),
  );

  /** A file of a song for the panel, from an upload or from the original game. */
  const readFile = Effect.fn("SongLibrary.readFile")(function* (path: string) {
    const name = songFileName(path);
    if (name === undefined) {
      const file = gameFile(path);
      return file === undefined ? undefined : yield* Effect.promise(() => Bun.file(file).bytes());
    }
    const [row] = yield* db
      .select()
      .from(songFiles)
      .where(eq(songFiles.name, name))
      .pipe(Effect.orDie);
    return row && new Uint8Array(row.content);
  });

  /** Replaces the charts and keeps the audio. */
  const putCharts = Effect.fn("SongLibrary.putCharts")(
    (admin: Admin, code: number, charts: ChartFiles) =>
      draft.change(
        Effect.gen(function* () {
          const { song, details } = yield* load(code);
          const audio = yield* readFile(details.audio);
          const seconds = audio && secondsOfAudio(audio);
          if (seconds === undefined) return yield* new Refused({ reason: "unusable_audio" });
          const counted = yield* inspect(charts, seconds);
          yield* put(code, { ...details, ...(yield* storeCharts(charts)), ...counted });
          yield* logged(admin, "changed", song.name);
        }),
      ),
  );

  const setHidden = Effect.fn("SongLibrary.setHidden")(
    (admin: Admin, code: number, isHidden: boolean) =>
      draft.change(
        Effect.gen(function* () {
          const [changed] = yield* db
            .update(songs)
            .set({ isHidden })
            .where(eq(songs.code, code))
            .returning({ name: songs.name })
            .pipe(Effect.orDie);
          if (changed === undefined) return yield* Effect.die("no such song");
          yield* logged(admin, "changed", changed.name);
        }),
      ),
  );

  /** Only songs that players never had can go. All others can be hidden. */
  const remove = Effect.fn("SongLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { catalog } = yield* draft.live;
        if (code < SONG_CODES.first || catalog.songs.some((song) => song.code === code))
          return yield* new Refused({ reason: "is_live" });
        const [removed] = yield* db
          .delete(songs)
          .where(eq(songs.code, code))
          .returning({ name: songs.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* logged(admin, "deleted", removed.name);
      }),
    ),
  );

  /** How all songs of a group look in the list. */
  const putLook = Effect.fn("SongLibrary.putLook")(
    (
      admin: Admin,
      group: number,
      {
        picture,
        colour,
        textColour,
      }: Omit<AlbumLook, "picture"> & { readonly picture: Uint8Array | undefined },
    ) =>
      draft.change(
        Effect.gen(function* () {
          const [changed] = yield* db
            .update(groups)
            .set({
              ...(picture && { albumPicture: yield* pictures.save("album", picture) }),
              albumColour: colour,
              albumTextColour: textColour,
            })
            .where(eq(groups.code, group))
            .returning({ name: groups.name })
            .pipe(Effect.orDie);
          if (changed === undefined) return yield* Effect.die("no such group");
          yield* log.record(admin, {
            kind: "catalog_changed",
            subject: "group",
            change: "changed",
            name: changed.name,
          });
        }),
      ),
  );

  return {
    list,
    find,
    create,
    changeFacts,
    putRecording,
    putCharts,
    setHidden,
    remove,
    putLook,
    readFile,
  };
});

export type SongPage = NonNullable<Effect.Success<ReturnType<Effect.Success<typeof make>["find"]>>>;

/** The songs of the game, with their audio and charts. */
export class SongLibrary extends Context.Service<SongLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/SongLibrary",
) {
  static readonly layer = Layer.effect(SongLibrary, make);
}
