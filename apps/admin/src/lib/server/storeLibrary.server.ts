import { addressOf } from "@/lib/picture-address";
import type { Admin } from "@sslo/auth/AdminSessions";
import { secondsOfAudio } from "@sslo/beatmaps/recording";
import { FIRST_NEW_CODE, memberNames } from "@sslo/content/catalog";
import type { StoreItem } from "@sslo/content/catalogChanges";
import {
  type ArtistPack,
  type Bundle,
  FIRST_NEW_ARTIST_PACK,
  FIRST_NEW_WALLPAPER,
  HANDWRITING_BUTTONS,
  VOICE_CLIPS,
  type Wallpaper,
} from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import {
  artistPacks,
  bundles,
  profilePictures,
  profileSets,
  wallpapers,
} from "@sslo/database/schema";
import { and, eq, notInArray } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Pictures } from "./pictures.server";
import { Refused } from "./refused.server";
import { SongFiles } from "./songFiles.server";
import type { Status } from "./themeLibrary.server";

export type WallpaperDesign = Omit<Wallpaper, "code">;
export type ProfileSetDesign = {
  readonly name: string;
  readonly group: number;
  /** For some members of the album, or for all of them. */
  readonly pictures: ReadonlyArray<{ readonly member: number; readonly picture: string }>;
};
export type ArtistPackDesign = Omit<ArtistPack, "code">;
export type BundleDesign = Omit<Bundle, "code">;

/** In seconds. The longest original clip has 6. */
const LONGEST_CLIP = 15;
const LARGEST_CLIP = 500_000;

type Coded = { readonly code: number };

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const files = yield* SongFiles;
  const log = yield* ActivityLog;

  /** Everything the shop sells besides cards and currencies, as it is in the draft. */
  const list = Effect.fn("StoreLibrary.list")(function* () {
    const { live, draft: catalog, next } = yield* draft.catalogs;
    const groups = new Map(catalog.groups.map((group) => [group.code, group]));
    const artists = new Map(catalog.artists.map((artist) => [artist.code, artist]));
    const withStatus = <Item extends Coded>(
      items: ReadonlyArray<Item>,
      published: ReadonlyArray<Coded>,
      coming: ReadonlyArray<Coded>,
    ) => {
      const isLive = new Set(published.map(({ code }) => code));
      const isComing = new Set(coming.map(({ code }) => code));
      return items
        .map((item) => {
          const status: Status = isLive.has(item.code)
            ? "live"
            : isComing.has(item.code)
              ? "released"
              : "draft";
          return { ...item, status };
        })
        .toReversed();
    };
    return {
      wallpapers: withStatus(
        catalog.wallpapers.map((wallpaper) => ({
          ...wallpaper,
          groupName: groups.get(wallpaper.group)?.name ?? "Unknown",
          picture: addressOf(wallpaper.small),
        })),
        live.wallpapers,
        next.catalog.wallpapers,
      ),
      profileSets: withStatus(
        catalog.profileSets.map((set) => ({
          ...set,
          groupName: groups.get(set.group)?.name ?? "Unknown",
        })),
        live.profileSets,
        next.catalog.profileSets,
      ),
      artistPacks: withStatus(
        catalog.artistPacks.map((pack) => ({
          ...pack,
          artistName: artists.get(pack.artist)?.name ?? "Unknown",
        })),
        live.artistPacks,
        next.catalog.artistPacks,
      ),
      bundles: withStatus(catalog.bundles, live.bundles, next.catalog.bundles),
      /** The albums that something can belong to, with a name for each member as on their cards. */
      groups: catalog.groups.map((group) => {
        const names = memberNames(group, artists);
        return {
          code: group.code,
          name: group.name,
          members: group.members.map(({ code }) => ({ code, name: names.get(code) ?? "Unknown" })),
        };
      }),
      artists: catalog.artists.map(({ code, name }) => ({ code, name })),
    };
  });

  const checkPictures = Effect.fnUntraced(function* (paths: ReadonlyArray<string>) {
    const found = yield* Effect.forEach(new Set(paths), pictures.exists);
    if (found.includes(false)) return yield* new Refused({ reason: "unusable_picture" });
  });

  /** Changes something that is there, or adds it with the next number. */
  const save = <E>(
    admin: Admin,
    item: StoreItem,
    code: number | null,
    name: string,
    write: Effect.Effect<void, E>,
  ) =>
    draft.change(
      Effect.andThen(
        write,
        log.recordChange(admin, item, code === null ? "created" : "changed", name),
      ),
    );

  const saveWallpaper = Effect.fn("StoreLibrary.saveWallpaper")(
    (admin: Admin, code: number | null, design: WallpaperDesign) =>
      save(
        admin,
        "wallpaper",
        code,
        design.name,
        Effect.gen(function* () {
          const { name, group, small, large, access } = design;
          yield* checkPictures([small, large]);
          const { catalog: live } = yield* draft.live;
          const before = live.wallpapers.find((wallpaper) => wallpaper.code === code);
          // Players who use it could not change their lobby any more
          if (before?.access.kind === "free" && access.kind !== "free")
            return yield* new Refused({ reason: "stays_free" });
          const columns = {
            name,
            groupCode: group,
            smallPicture: small,
            largePicture: large,
            access,
          };
          if (code === null)
            yield* db.insert(wallpapers).values({
              code: yield* draft.nextCode(wallpapers, wallpapers.code, FIRST_NEW_WALLPAPER),
              ...columns,
            });
          else yield* db.update(wallpapers).set(columns).where(eq(wallpapers.code, code));
        }).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die)),
      ),
  );

  const saveProfileSet = Effect.fn("StoreLibrary.saveProfileSet")(
    (admin: Admin, code: number | null, { name, group, pictures: faces }: ProfileSetDesign) =>
      save(
        admin,
        "profile_set",
        code,
        name,
        Effect.gen(function* () {
          yield* checkPictures(faces.map(({ picture }) => picture));
          const { catalog: live } = yield* draft.live;
          const published = live.profileSets.find((set) => set.code === code);
          const members = faces.map(({ member }) => member);
          if (published?.pictures.some(({ member }) => !members.includes(member)))
            return yield* new Refused({ reason: "is_live" });

          const setCode =
            code ?? (yield* draft.nextCode(profileSets, profileSets.code, FIRST_NEW_CODE));
          if (code === null)
            yield* db.insert(profileSets).values({ code: setCode, name, groupCode: group });
          else yield* db.update(profileSets).set({ name }).where(eq(profileSets.code, code));
          yield* db
            .delete(profilePictures)
            .where(
              and(
                eq(profilePictures.setCode, setCode),
                notInArray(profilePictures.memberCode, members),
              ),
            );
          const first = yield* draft.nextCode(
            profilePictures,
            profilePictures.code,
            FIRST_NEW_CODE,
          );
          // Pictures that are there keep their numbers, which players have
          for (const [index, { member, picture }] of faces.entries())
            yield* db
              .insert(profilePictures)
              .values({ code: first + index, setCode, memberCode: member, picture })
              .onConflictDoUpdate({
                target: [profilePictures.setCode, profilePictures.memberCode],
                set: { picture },
              });
        }).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die)),
      ),
  );

  /** Keeps a voice clip, before the pack that it is for is saved. Returns its path. */
  const saveClip = Effect.fn("StoreLibrary.saveClip")(function* (content: Uint8Array) {
    const seconds = secondsOfAudio(content);
    if (seconds === undefined || seconds > LONGEST_CLIP || content.length > LARGEST_CLIP)
      return yield* new Refused({ reason: "unusable_clip" });
    return yield* files.save(content, "ogg");
  });

  const saveArtistPack = Effect.fn("StoreLibrary.saveArtistPack")(
    (admin: Admin, code: number | null, { artist, ...design }: ArtistPackDesign) =>
      save(
        admin,
        "artist_pack",
        code,
        design.name,
        Effect.gen(function* () {
          const { picture, detailPicture, handwriting, voice } = design;
          const buttons = HANDWRITING_BUTTONS.flatMap((button) => handwriting[button] ?? []);
          yield* checkPictures([picture, detailPicture, ...buttons]);
          const clips = VOICE_CLIPS.flatMap((clip) => voice.clips[clip] ?? []);
          if ((yield* Effect.forEach(clips, files.exists)).includes(false))
            return yield* new Refused({ reason: "unusable_clip" });
          const columns = { ...design, artistCode: artist };
          if (code === null)
            yield* db.insert(artistPacks).values({
              code: yield* draft.nextCode(artistPacks, artistPacks.code, FIRST_NEW_ARTIST_PACK),
              ...columns,
            });
          else yield* db.update(artistPacks).set(columns).where(eq(artistPacks.code, code));
        }).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die)),
      ),
  );

  const saveBundle = Effect.fn("StoreLibrary.saveBundle")(
    (admin: Admin, code: number | null, { name, text, ...design }: BundleDesign) =>
      save(
        admin,
        "bundle",
        code,
        name.english,
        Effect.gen(function* () {
          yield* checkPictures([design.picture]);
          const columns = {
            ...design,
            name: name.english,
            koreanName: name.korean,
            text: text.english,
            koreanText: text.korean,
          };
          if (code === null) yield* db.insert(bundles).values(columns);
          else yield* db.update(bundles).set(columns).where(eq(bundles.code, code));
        }).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die)),
      ),
  );

  const TABLES = {
    wallpaper: { table: wallpapers, key: "wallpapers" },
    profile_set: { table: profileSets, key: "profileSets" },
    artist_pack: { table: artistPacks, key: "artistPacks" },
    bundle: { table: bundles, key: "bundles" },
  } as const;

  /** Only works before anybody could get it. */
  const remove = Effect.fn("StoreLibrary.remove")((admin: Admin, item: StoreItem, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { table, key } = TABLES[item];
        const { catalog: live } = yield* draft.live;
        if (live[key].some((published) => published.code === code))
          return yield* new Refused({ reason: item === "bundle" ? "was_on_sale" : "is_live" });
        const [removed] = yield* db
          .delete(table)
          .where(eq(table.code, code))
          .returning({ name: table.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, item, "deleted", removed.name);
      }),
    ),
  );

  return {
    list,
    saveWallpaper,
    saveProfileSet,
    saveClip,
    saveArtistPack,
    saveBundle,
    remove,
  };
});

export type StoreItems = Effect.Success<ReturnType<Effect.Success<typeof make>["list"]>>;

/** Wallpapers, sets of profile pictures, artist packs, and the offers for them. */
export class StoreLibrary extends Context.Service<StoreLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/StoreLibrary",
) {
  static readonly layer = Layer.effect(StoreLibrary, make);
}
