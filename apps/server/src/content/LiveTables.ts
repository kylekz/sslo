import type { ProductKey } from "@sslo/content/GameContent";
import { type PackOffer, packOffers } from "@sslo/content/offers";
import { PALE_BLUE_DOT, releaseByTheme } from "@sslo/content/releases";
import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { AppConfig } from "../AppConfig.ts";
import { Content } from "../http/Content.ts";
import { LiveContent, type Revision } from "./LiveContent.ts";

/** The columns we read. All others are passed on as they are. */
const Row = Schema.StructWithRest(
  Schema.Struct({
    code: Schema.Int,
    productName: Schema.NullOr(Schema.Int),
    descriptionImage: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  [Schema.Record(Schema.String, Schema.Json)],
);
type Row = typeof Row.Type;

const Rows = Schema.fromJsonString(Schema.Array(Row));
type Rows = typeof Rows.Type;

/** The tables the panel changes, by the client's short file name. */
const TABLES = {
  rcs: "RecommendStoreData",
  cds: "CardStoreData",
  hps: "HeadphoneStoreData",
  rps: "RhythmPointStoreData",
  dcs: "SpecialStoreData",
} as const;
type Table = keyof typeof TABLES;

const PRODUCT_TABLES = {
  cds: { kind: "card_pack", priceColumn: "price" },
  hps: { kind: "headphones", priceColumn: "price" },
  rps: { kind: "rhythm_points", priceColumn: "price" },
  dcs: { kind: "special", priceColumn: "price1" },
} as const satisfies Partial<Record<Table, { kind: ProductKey["kind"]; priceColumn: string }>>;

/** The client needs every row at login, so a product is hidden by starting its sale in 2100. */
const NEVER = 4_102_444_800_000;

/** The tab "Group Limited Theme Package". */
const LIMITED_TAB = 101;

const PLAIN_DESCRIPTION = 1;

/** Stands in for pictures that nobody has any more. */
const BLANK_PICTURE = "blank.png";

const checksum = (text: string): number => Bun.hash.crc32(text) & 0x7fffffff;

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { gameKey } = yield* AppConfig;
  const { assetContext, find } = yield* Content;
  const live = yield* LiveContent;

  const decrypt = (file: Uint8Array): string => {
    const cipher = createDecipheriv("aes-256-ecb", gameKey, null);
    const encrypted = Buffer.from(
      Buffer.from(Bun.gunzipSync(new Uint8Array(file))).toString(),
      "base64",
    );
    return Buffer.concat([cipher.update(encrypted), cipher.final()]).toString();
  };

  const encrypt = (text: string): Uint8Array => {
    const cipher = createCipheriv("aes-256-ecb", gameKey, null);
    const encrypted = Buffer.concat([cipher.update(text), cipher.final()]).toString("base64");
    return Bun.gzipSync(Buffer.from(encrypted));
  };

  /** The table as the toolkit built it, which already has our own address in its links. */
  const original = Effect.fnUntraced(function* (table: Table) {
    const file = find(`/tables/${table}.json.gz`);
    if (file === undefined) return yield* Effect.die(`there is no table ${table}`);
    return yield* Schema.decodeUnknownEffect(Rows)(decrypt(yield* files.readFile(file)));
  }, Effect.orDie);

  const hasPicture = (url: string): boolean => {
    const { pathname } = new URL(url);
    const localized = pathname.replace(/^\/cdn/, "").replace(/\.png$/i, "_enUS.png");
    return find(decodeURI(localized))?.endsWith(BLANK_PICTURE) === false;
  };

  /** Copies the offer that once sold the same cards, with its pictures and texts. */
  const offerRow = (offer: PackOffer, template: Row): Row => {
    const { productName } = template;
    // The texts and the large picture of the offer it borrows belong to another theme
    const { descriptionImage, ...texts } =
      offer.theme.release === PALE_BLUE_DOT
        ? { descriptionImage: null, productDescription: productName, description: productName }
        : template;
    const row = {
      ...template,
      ...texts,
      code: offer.code,
      storeMenuID: LIMITED_TAB,
      orderIndex: offer.code,
      price: offer.price,
      buyCount: offer.perDay ?? 0,
      onedaySell: offer.perDay !== null,
      sellStartAt: offer.startsAt,
      sellEndAt: offer.endsAt,
      // These counted towards a prize that no longer exists
      pointReward: null,
      getPoint: null,
      linkData: null,
    };
    return descriptionImage && hasPicture(descriptionImage)
      ? row
      : { ...row, descriptionType: PLAIN_DESCRIPTION, descriptionImage: null };
  };

  const withOffers = (rows: Rows, { content, publishedAt }: Revision): Rows => {
    const byCode = new Map(rows.map((row) => [row.code, row]));
    const added = packOffers(content)
      .filter((offer) => offer.endsAt > publishedAt)
      .flatMap((offer) => {
        const offers = releaseByTheme.get(offer.theme.release)?.offers;
        const template = offers && byCode.get(offer.size === 10 ? offers.ten : offers.one);
        return template === undefined ? [] : [offerRow(offer, template)];
      });
    return [...rows, ...added];
  };

  const withTerms = (rows: Rows, table: keyof typeof PRODUCT_TABLES, { content }: Revision) => {
    const { kind, priceColumn } = PRODUCT_TABLES[table];
    const products = new Map(
      content.products.filter((product) => product.kind === kind).map((row) => [row.code, row]),
    );
    return rows.map((row) => {
      const terms = products.get(row.code);
      return terms === undefined
        ? row
        : {
            ...row,
            [priceColumn]: terms.price,
            sellStartAt: terms.isOnSale ? null : NEVER,
            sellEndAt: null,
          };
    });
  };

  const isChanged = (table: Table, { content }: Revision): boolean =>
    table === "rcs"
      ? content.themes.length > 0
      : content.products.some(({ kind }) => kind === PRODUCT_TABLES[table].kind);

  const build = Effect.fn("LiveTables.build")(function* (revision: Revision) {
    const names: ReadonlyArray<Table> = ["rcs", "cds", "hps", "rps", "dcs"];
    const tables = yield* Effect.forEach(
      names.filter((table) => isChanged(table, revision)),
      Effect.fnUntraced(function* (table) {
        const rows = yield* original(table);
        const text = JSON.stringify(
          table === "rcs" ? withOffers(rows, revision) : withTerms(rows, table, revision),
        );
        return { table, version: checksum(text), file: encrypt(text) };
      }),
    );
    const base = assetContext.context.CdnAddress?.file ?? "";
    const context = {
      ...assetContext.context,
      ...Object.fromEntries(
        tables.map(({ table, version }) => [
          TABLES[table],
          // The number keeps older tables available to players who are still downloading them
          { file: `${base}tables/r${revision.id}/${table}.json.gz`, version },
        ]),
      ),
    };
    return {
      assetContext: { version: checksum(JSON.stringify(context)), context },
      files: new Map(tables.map(({ table, file }) => [`${table}.json.gz`, file])),
    };
  });

  /** Building takes a moment and always gives the same result. */
  const built = new Map<number, Effect.Success<ReturnType<typeof build>>>();

  const bundle = Effect.fnUntraced(function* (revision: Revision) {
    const done = built.get(revision.id) ?? (yield* build(revision));
    built.set(revision.id, done);
    return done;
  });

  return {
    /** Lists every table and where to download it. */
    assetContext: Effect.gen(function* () {
      const revision = yield* live.current;
      return revision.id === 0 ? assetContext : (yield* bundle(revision)).assetContext;
    }),
    /** A table as it was in one revision. */
    file: Effect.fn("LiveTables.file")(function* (revisionId: number, name: string) {
      const revision = yield* live.find(revisionId);
      return revision && (yield* bundle(revision)).files.get(name);
    }),
  };
});

/** The game's data tables with everything the admin panel published. */
export class LiveTables extends Context.Service<LiveTables, Effect.Success<typeof make>>()(
  "@sslo/server/content/LiveTables",
) {
  static readonly layer = Layer.effect(LiveTables, make);
}
