import type { AlbumLook, SongDetails } from "@sslo/content/catalog";
import type { ProductKey } from "@sslo/content/GameContent";
import { dayAt } from "@sslo/content/koreanDays";
import { Config, Context, Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../../../..", import.meta.url));

const Texts = Schema.Array(Schema.Struct({ code: Schema.Int, enUS: Schema.NullOr(Schema.String) }));

const Song = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  trackNumber: Schema.Int,
  releaseDate: Schema.Finite,
  /** Some songs have several genres, such as 3,4. The first one counts. */
  musicType: Schema.String,
  sound: Schema.String,
  previewSound: Schema.String,
  seqEasy: Schema.String,
  seqNormal: Schema.String,
  seqHard: Schema.String,
  easyPatternCount: Schema.Int,
  normalPatternCount: Schema.Int,
  hardPatternCount: Schema.Int,
  album: Schema.String,
  albumBgColor: Schema.String,
  albumFontColor: Schema.String,
});

const SongLength = Schema.Struct({ code: Schema.Int, seconds: Schema.Finite });

/** The game's files name each other by their address on one of the original CDNs. */
const pathOf = (url: string): string => decodeURI(new URL(url).pathname).replace(/^\/cdn/, "");

/** The game writes colours like 0x1c3f43FF, with the opacity at the end. */
const colourOf = (colour: string): string => `#${colour.slice(2, 8)}`;

/** What the game's files say about a song, in the form the panel uses for its own songs. */
const originalSong = (song: typeof Song.Type, seconds: number) => ({
  details: {
    trackNumber: song.trackNumber,
    releasedOn: dayAt(song.releaseDate),
    genre: Number.parseInt(song.musicType, 10),
    audio: pathOf(song.sound),
    preview: pathOf(song.previewSound),
    easy: pathOf(song.seqEasy),
    normal: pathOf(song.seqNormal),
    hard: pathOf(song.seqHard),
    seconds,
    easyNotes: song.easyPatternCount,
    normalNotes: song.normalPatternCount,
    hardNotes: song.hardPatternCount,
  } satisfies SongDetails,
  look: {
    picture: pathOf(song.album),
    colour: colourOf(song.albumBgColor),
    textColour: colourOf(song.albumFontColor),
  } satisfies AlbumLook,
});

const Product = Schema.Struct({
  code: Schema.Int,
  productName: Schema.Int,
  price: Schema.Int,
});

const CardPack = Schema.Struct({ ...Product.fields, paymentCategory: Schema.Int });

const Special = Schema.Struct({
  code: Schema.Int,
  productName: Schema.Int,
  price1: Schema.Int,
});

/** A wallpaper for the lobby, as the shop listed it. Its own name is wrong in some rows. */
const Background = Schema.Struct({ lobbyBgID: Schema.Int, analyticsData: Schema.String });

const ProfilePicture = Schema.Struct({ code: Schema.Int, eventType: Schema.Int });

/** Names of things that were sold together, such as sets of profile pictures. */
const Bundle = Schema.Struct({ code: Schema.Int, name: Schema.NumberFromString });

export type ProductInfo = ProductKey & {
  readonly name: string;
  readonly price: number;
  readonly currency: "diamonds" | "rhythm points";
};

const PREMIUM = 1;
const THEME_EXCHANGER = 0;

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const root = yield* Config.NonEmptyString("CONTENT_ROOT").pipe(Config.withDefault(REPOSITORY));

  const read = <A, I>(path: string, schema: Schema.Codec<A, I>) =>
    Effect.flatMap(
      files.readFileString(join(root, "work", path)),
      Schema.decodeUnknownEffect(Schema.fromJsonString(schema)),
    );
  const table = <A, I>(name: string, row: Schema.Codec<A, I>) =>
    read(`catalog/${name}.json`, Schema.Array(row));

  const tables = yield* Effect.all(
    {
      texts: read("catalog/lcd.json", Texts),
      songs: table("msd", Song),
      lengths: table("song_lengths", SongLength),
      packs: table("cds", CardPack),
      headphones: table("hps", Product),
      points: table("rps", Product),
      specials: table("dcs", Special),
      backgrounds: table("lbs", Background),
      pictures: table("prd", ProfilePicture),
      bundles: table("cpy", Bundle),
      index: read("cdn/index.json", Schema.Record(Schema.String, Schema.String)),
    },
    { concurrency: "unbounded" },
  );
  const { texts, songs, lengths, packs, headphones, points, specials, index } = tables;

  const english = new Map(texts.map((text) => [text.code, text.enUS?.trim()]));
  const nameOf = (row: { readonly localeName: number } | undefined): string =>
    (row && english.get(row.localeName)) || "Unknown";

  const secondsOf = new Map(lengths.map(({ code, seconds }) => [code, seconds]));

  const productOf = (
    kind: ProductKey["kind"],
    { code, productName, price }: typeof Product.Type,
    currency: ProductInfo["currency"] = "diamonds",
  ): ProductInfo => ({
    kind,
    code,
    name: english.get(productName) ?? "Unknown",
    price,
    currency,
  });

  const products = [
    // The free packs were given for watching an ad
    ...packs
      .filter(({ price }) => price > 0)
      .map((pack) =>
        productOf(
          "card_pack",
          pack,
          pack.paymentCategory === PREMIUM ? "diamonds" : "rhythm points",
        ),
      ),
    ...headphones.map((row) => productOf("headphones", row)),
    ...points.map((row) => productOf("rhythm_points", row)),
    // The server cannot deliver any of the others yet
    ...specials
      .filter(({ code }) => code === THEME_EXCHANGER)
      .map((row) => productOf("special", { ...row, price: row.price1 })),
  ];

  /** Wallpapers that not everyone has, such as "HeeJin 'Oh my god yes'". */
  const backgrounds = tables.backgrounds
    .filter(({ analyticsData }) => !analyticsData.startsWith("[Free]"))
    .map(({ lobbyBgID, analyticsData }) => ({
      code: lobbyBgID,
      name: analyticsData.replace(/^\[Event\] /, "").replace(/ Wallpapa?er$/, ""),
    }));

  const bundleNames = new Map(tables.bundles.map(({ code, name }) => [code, english.get(name)]));
  /** Sets of profile pictures that not everyone has. */
  const profileSets = [...new Set(tables.pictures.map(({ eventType }) => eventType))]
    .filter((code) => code !== 0)
    .map((code) => ({
      code,
      name: (bundleNames.get(code) ?? `Set ${code}`).replace(/ Profile (Set|Package) Offer$/, ""),
    }));

  /** Where a file the game downloads is on this computer. */
  const gameFile = (path: string): string | undefined => {
    const file = index[path];
    return file && join(root, file);
  };

  return {
    products,
    backgrounds,
    profileSets,
    songNames: new Map(songs.map((song) => [song.code, nameOf(song)])),
    originalSongs: new Map(
      songs.map((song) => [song.code, originalSong(song, secondsOf.get(song.code) ?? 0)]),
    ),
    gameFile,
  };
});

/** Names, original prices and files of the original game. */
export class GameTables extends Context.Service<GameTables, Effect.Success<typeof make>>()(
  "@sslo/admin/GameTables",
) {
  static readonly layer = Layer.effect(GameTables, make);
}
