import type { ProductKey } from "@sslo/content/GameContent";
import { RELEASES } from "@sslo/content/releases";
import { Config, Context, Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../../../../..", import.meta.url));

const Texts = Schema.Array(Schema.Struct({ code: Schema.Int, enUS: Schema.NullOr(Schema.String) }));

const Theme = Schema.Struct({ code: Schema.Int, localeName: Schema.Int });

const Card = Schema.Struct({
  code: Schema.Int,
  groupID: Schema.Int,
  theme: Schema.Int,
  /** 1 for prism cards. */
  type: Schema.Int,
  sellStartAt: Schema.NullOr(Schema.Finite),
  cardImageSmall: Schema.NullOr(Schema.String),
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

/** What the panel shows for a release of limited themes. */
export type ReleaseInfo = {
  /** The code of its first theme. */
  readonly code: number;
  readonly name: string;
  readonly group: string;
  readonly cards: number;
  /** When the original game first sold it. */
  readonly firstSoldAt: number;
  /** Some cards to show pictures of. */
  readonly samples: ReadonlyArray<number>;
};

export type ProductInfo = ProductKey & {
  readonly name: string;
  readonly price: number;
  readonly currency: "diamonds" | "rhythm points";
};

const SAMPLES = 4;
const PREMIUM = 1;
const THEME_EXCHANGER = 0;

const byCode = <A extends { readonly code: number }>(
  rows: ReadonlyArray<A>,
): ReadonlyMap<number, A> => new Map(rows.map((row) => [row.code, row]));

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

  const { texts, themes, cards, groups, songs, packs, headphones, points, specials, index } =
    yield* Effect.all(
      {
        texts: read("catalog/lcd.json", Texts),
        themes: table("tmd", Theme),
        cards: table("cdd", Card),
        groups: table("grd", Group),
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
  const themesByCode = byCode(themes);
  const groupsByCode = byCode(groups);
  const cardsByCode = byCode(cards);

  const releases = RELEASES.flatMap((release): ReadonlyArray<ReleaseInfo> => {
    const own = cards.filter((card) => release.themes.includes(card.theme));
    const [first] = own;
    if (first === undefined) return [];
    return [
      {
        code: release.themes[0],
        name: release.themes.map((code) => nameOf(themesByCode.get(code))).join(" + "),
        group: nameOf(groupsByCode.get(first.groupID)),
        cards: own.length,
        firstSoldAt: first.sellStartAt ?? 0,
        samples: own
          .filter(({ type }) => type === 0)
          .slice(0, SAMPLES)
          .map(({ code }) => code),
      },
    ];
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

  /** The picture of a card, as a path on this computer. */
  const cardPicture = (code: number): string | undefined => {
    const url = cardsByCode.get(code)?.cardImageSmall;
    if (!url) return undefined;
    const file = index[decodeURI(new URL(url).pathname).replace(/^\/cdn/, "")];
    return file && join(root, file);
  };

  return {
    releases,
    products,
    songNames: new Map(songs.map((song) => [song.code, nameOf(song)])),
    cardPicture,
  };
});

/** Names, original prices and pictures from the game's own files. */
export class GameTables extends Context.Service<GameTables, Effect.Success<typeof make>>()(
  "@sslo/admin/GameTables",
) {
  static readonly layer = Layer.effect(GameTables, make);
}
