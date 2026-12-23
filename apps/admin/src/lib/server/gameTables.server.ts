import type { ProductKey } from "@sslo/content/GameContent";
import { Config, Context, Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../../../..", import.meta.url));

const Texts = Schema.Array(Schema.Struct({ code: Schema.Int, enUS: Schema.NullOr(Schema.String) }));

const Card = Schema.Struct({ code: Schema.Int, groupID: Schema.Int });

/** A member, who has a row for every group they are in. */
const Artist = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  group: Schema.Int,
  orderIndex: Schema.Int,
});

const Group = Schema.Struct({ code: Schema.Int, localeName: Schema.Int });

const Song = Schema.Struct({ code: Schema.Int, localeName: Schema.Int, groupData: Schema.Int });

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

export type GroupInfo = {
  readonly code: number;
  readonly name: string;
  readonly members: ReadonlyArray<{ readonly code: number; readonly name: string }>;
};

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

  const { texts, cards, artists, groupRows, songs, packs, headphones, points, specials, index } =
    yield* Effect.all(
      {
        texts: read("catalog/lcd.json", Texts),
        cards: table("cdd", Card),
        artists: table("atd", Artist),
        groupRows: table("grd", Group),
        songs: table("msd", Song),
        packs: table("cds", CardPack),
        headphones: table("hps", Product),
        points: table("rps", Product),
        specials: table("dcs", Special),
        index: read("cdn/index.json", Schema.Record(Schema.String, Schema.String)),
      },
      { concurrency: "unbounded" },
    );

  const english = new Map(texts.map((text) => [text.code, text.enUS?.trim()]));
  const nameOf = (row: { readonly localeName: number } | undefined): string =>
    (row && english.get(row.localeName)) || "Unknown";

  /** Groups with cards. A solo act counts as a group of one, with several places for cards. */
  const withCards = new Set(cards.map((card) => card.groupID));
  const groups = groupRows
    .filter(({ code }) => withCards.has(code))
    .map((group): GroupInfo => {
      const members = artists
        .filter((artist) => artist.group === group.code)
        .toSorted((one, other) => one.orderIndex - other.orderIndex);
      const isSolo = new Set(members.map(nameOf)).size === 1;
      return {
        code: group.code,
        name: nameOf(group),
        members: members.map((member, index) => ({
          code: member.code,
          name: isSolo ? `${nameOf(member)}, card ${index + 1}` : nameOf(member),
        })),
      };
    });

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

  /** Where a file the game downloads is on this computer. */
  const gameFile = (path: string): string | undefined => {
    const file = index[path];
    return file && join(root, file);
  };

  return {
    groups,
    products,
    songNames: new Map(songs.map((song) => [song.code, nameOf(song)])),
    gameFile,
  };
});

/** Names, original prices and files of the original game. */
export class GameTables extends Context.Service<GameTables, Effect.Success<typeof make>>()(
  "@sslo/admin/GameTables",
) {
  static readonly layer = Layer.effect(GameTables, make);
}
