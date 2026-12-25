import { Bundle, MOST_IN_BUNDLE, WallpaperAccess } from "@sslo/content/storeItems";
import { Schema } from "effect";

const { name, text, price, startsAt, endsAt } = Bundle.fields;

/** What custom/<folder>/wallpapers.json says: wallpapers for the lobby, and offers that sell some of them together. */
export const WallpaperCollection = Schema.Struct({
  /** In the order of their numbers. */
  wallpapers: Schema.NonEmptyArray(
    Schema.Struct({
      /** A square in the same folder. */
      picture: Schema.NonEmptyString,
      name: Schema.NonEmptyString,
      /** The album that the shop lists it under, which the panel has already. */
      album: Schema.NonEmptyString,
      access: WallpaperAccess,
    }),
  ),
  offers: Schema.Array(
    Schema.Struct({
      name,
      text,
      price,
      startsAt,
      endsAt,
      /** The names of what is in it. The shop shows the first one. */
      wallpapers: Schema.NonEmptyArray(Schema.String).check(Schema.isMaxLength(MOST_IN_BUNDLE)),
    }).check(Schema.makeFilter((offer) => offer.startsAt < offer.endsAt)),
  ),
}).check(
  Schema.makeFilter(({ wallpapers, offers }) => {
    const names = new Set(wallpapers.map((wallpaper) => wallpaper.name));
    if (names.size < wallpapers.length) return "two wallpapers have the same name";
    const unknown = offers.flatMap((offer) => offer.wallpapers.filter((one) => !names.has(one)));
    return unknown.length === 0 || `no wallpaper is called ${unknown.join(", ")}`;
  }),
);
export type WallpaperCollection = typeof WallpaperCollection.Type;

/** From the root of the repository. */
export const pictureOf = (folder: string, { picture }: { readonly picture: string }) =>
  `custom/${folder}/${picture}`;
