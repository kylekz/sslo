import { gameText, runChange, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { StoreLibrary } from "@/lib/server/storeLibrary.server";
import { PicturePath, words } from "@/lib/server/words.server";
import { ArtistPack, Bundle, Wallpaper } from "@sslo/content/storeItems";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

/** Longer than other names, because the original ones have an album in them too. */
const Name = gameText(60).check(Schema.isNonEmpty());

/** Without a number for something new. */
const designOf = <S extends Schema.Top>(design: S) =>
  Schema.Struct({ code: Schema.NullOr(Schema.Int), design });

export const $fetchStoreItems = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(StoreLibrary, (library) => library.list())));

const WallpaperDesign = Schema.Struct({
  name: Name,
  group: Schema.Int,
  small: PicturePath,
  large: PicturePath,
  access: Wallpaper.fields.access,
});

export const $saveWallpaper = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(designOf(WallpaperDesign)))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(StoreLibrary, (library) => library.saveWallpaper(context.admin, code, design)),
    ),
  );

const ProfileSetDesign = Schema.Struct({
  name: Name,
  group: Schema.Int,
  pictures: Schema.Array(Schema.Struct({ member: Schema.Int, picture: PicturePath })).check(
    Schema.isMinLength(1),
  ),
});

export const $saveProfileSet = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(designOf(ProfileSetDesign)))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(StoreLibrary, (library) =>
        library.saveProfileSet(context.admin, code, design),
      ),
    ),
  );

const { code: _, ...pack } = ArtistPack.fields;
const ArtistPackDesign = Schema.Struct({
  ...pack,
  name: Name,
  picture: PicturePath,
  detailPicture: PicturePath,
}).check(Schema.makeFilter(({ handwriting, voice }) => handwriting.isUsed || voice.isUsed));

export const $saveArtistPack = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(designOf(ArtistPackDesign)))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(StoreLibrary, (library) =>
        library.saveArtistPack(context.admin, code, design),
      ),
    ),
  );

const { code: __, ...bundle } = Bundle.fields;
const BundleDesign = Schema.Struct({
  ...bundle,
  name: words(60),
  text: words(300),
  picture: PicturePath,
}).check(Schema.makeFilter(({ startsAt, endsAt }) => startsAt < endsAt));

export const $saveBundle = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(designOf(BundleDesign)))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(StoreLibrary, (library) => library.saveBundle(context.admin, code, design)),
    ),
  );

/** Keeps a voice clip, and returns its path. */
export const $uploadClip = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.fromFormData(Schema.Struct({ file: Upload }))))
  .handler(({ data: { file } }) =>
    run(
      Effect.flatMap(StoreLibrary, (library) => library.saveClip(file)).pipe(
        Effect.catchTag("Refused", () => Effect.succeed(null)),
      ),
    ),
  );

export const $deleteStoreItem = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({
        item: Schema.Literals(["wallpaper", "profile_set", "artist_pack", "bundle"]),
        code: Schema.Int,
      }),
    ),
  )
  .handler(({ data: { item, code }, context }) =>
    runChange(Effect.flatMap(StoreLibrary, (library) => library.remove(context.admin, item, code))),
  );
