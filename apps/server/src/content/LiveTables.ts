import { FIRST_CUSTOM_THEME, isCustomTheme } from "@sslo/content/customThemes";
import type { ProductKey } from "@sslo/content/GameContent";
import { type PackOffer, packOffers } from "@sslo/content/offers";
import type { themeReleases } from "@sslo/database/schema";
import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { AppConfig } from "../AppConfig.ts";
import { Content } from "../http/Content.ts";
import { type CustomTheme, CustomThemes } from "../themes/CustomThemes.ts";
import { LiveContent, type Revision } from "./LiveContent.ts";

/** The columns we read. All others are passed on as they are. */
const Row = Schema.StructWithRest(
  Schema.Struct({
    code: Schema.Int,
    productName: Schema.optionalKey(Schema.NullOr(Schema.Int)),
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
  tmd: "ThemeData",
  cdd: "CardData",
  lcd: "LocaleData",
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

/** Old offers whose other columns fit any theme. Their pictures and texts do not. */
const EXAMPLE_OFFERS = { ten: 1828, one: 1829 };

/** Texts for themes from the admin panel start here, far above the game's own. */
const FIRST_TEXT = 400_000_000;

/** After all themes of the original game. */
const FIRST_CUSTOM_ORDER = 1_000;

type Release = typeof themeReleases.$inferSelect;

const textsOf = (theme: number) => {
  const name = FIRST_TEXT + theme * 10;
  return { name, ten: name + 1, one: name + 2 };
};

/** Stands in for pictures that nobody has any more. */
const BLANK_PICTURE = "blank.png";

const checksum = (text: string): number => Bun.hash.crc32(text) & 0x7fffffff;

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { gameKey } = yield* AppConfig;
  const { assetContext, find } = yield* Content;
  const live = yield* LiveContent;
  const customThemes = yield* CustomThemes;

  /** The address below which the game downloads its files. */
  const base = assetContext.context.CdnAddress?.file ?? "";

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

  /** The game keeps a picture under the number of its card, and only asks again when the one after ?v= changes. */
  const addressOf = (path: string): string => {
    const url = new URL(path.slice(1), base);
    url.searchParams.set("v", `${checksum(path)}`);
    return url.href;
  };

  /** What a release without an old offer shows in the shop: pictures from the panel, and a text with its name. */
  const newLook = ({ theme, size }: PackOffer, release: Release | undefined, template: Row) => {
    const isTen = size === 10;
    // The game has no text that names Pale Blue Dot, so it shows the name of the pack
    const text = isCustomTheme(theme.release)
      ? textsOf(theme.release)[isTen ? "ten" : "one"]
      : (template.productName ?? null);
    const picture = isTen ? release?.tenPicture : release?.onePicture;
    return {
      descriptionImage: null,
      productDescription: text,
      description: text,
      productImage: picture ? addressOf(picture) : null,
      productBgImage: release?.backdrop ? addressOf(release.backdrop) : null,
    };
  };

  /** Copies the offer that once sold the same cards, or any other one with a new look. */
  const offerRow = (offer: PackOffer, release: Release | undefined, template: Row): Row => {
    const isOriginal = release?.tenOffer !== null && release?.tenOffer !== undefined;
    const { descriptionImage, ...look } = isOriginal ? template : newLook(offer, release, template);
    const row = {
      ...template,
      ...look,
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

  const offerRows = (
    rows: Rows,
    { content, publishedAt }: Revision,
    releases: ReadonlyArray<Release>,
  ): Rows => {
    const templates = new Map(rows.map((row) => [row.code, row]));
    const releasesById = new Map(releases.map((release) => [release.id, release]));
    return packOffers(content)
      .filter((offer) => offer.endsAt > publishedAt)
      .flatMap((offer) => {
        const release = releasesById.get(offer.theme.release);
        const isTen = offer.size === 10;
        const own = isTen ? release?.tenOffer : release?.oneOffer;
        const template = templates.get(own ?? (isTen ? EXAMPLE_OFFERS.ten : EXAMPLE_OFFERS.one));
        return template === undefined ? [] : [offerRow(offer, release, template)];
      });
  };

  const themeRow = (theme: CustomTheme): Row => ({
    code: theme.code,
    localeName: textsOf(theme.code).name,
    analyticsData: theme.name,
    nameImageSmall: addressOf(theme.smallName),
    nameImageLarge: addressOf(theme.largeName),
    nameImageZoom: null,
    themeTypeCode: theme.frame,
    cardbookMarkCode: "[901]",
    limitedType: 1,
    themePercentage: 0,
    selectRate: 0,
    orderIndex: FIRST_CUSTOM_ORDER + theme.code - FIRST_CUSTOM_THEME,
    effectType: 0,
    specialType: null,
    rehearsalTheme: false,
  });

  const cardRows = (theme: CustomTheme): Rows =>
    theme.cards.map((card) => ({
      code: card.code,
      theme: theme.code,
      groupID: theme.groupCode,
      artistID: card.memberCode,
      type: card.isPrism ? 1 : 0,
      cardImageSmall: addressOf(card.smallPicture),
      cardImageLarge: addressOf(card.largePicture),
      cardImageLargeRemove: null,
      cardImageRemovePosition: null,
      zoomUpCardImage: null,
      zoomUpCardVideo: null,
      zoomUpCardVideoDes: null,
      zoomUpCardVideoPreview: null,
      zoomUpCardVideoSound: null,
      zoomUpCardVideoUnlock: null,
      percentage: 0,
      intensifyPercentage: 0,
      material: 0,
      prism: null,
      isSelect: false,
      myStoreAppear: false,
      selectStartAt: null,
      sellStartAt: theme.publishedAt,
      sellEndAt: NEVER,
    }));

  /** The same text in every language, because the panel only asks for one. */
  const textRows = (rows: Rows, theme: CustomTheme): Rows => {
    const languages = Object.keys(rows[0] ?? {}).filter((column) => column !== "code");
    const codes = textsOf(theme.code);
    const text = (code: number, value: string) => ({
      ...Object.fromEntries(languages.map((language) => [language, value])),
      code,
    });
    return [
      text(codes.name, theme.name),
      text(codes.ten, `Chance for Limited Theme\n'${theme.name}'!\n2x Chance for Prism!`),
      text(codes.one, `Chance for Limited Theme\n'${theme.name}'!`),
    ];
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

  /** What a revision does to each table. The others stay as the toolkit built them. */
  const editsOf = Effect.fnUntraced(function* (revision: Revision) {
    const { content, publishedAt } = revision;
    const edits: Array<{ readonly table: Table; readonly edit: (rows: Rows) => Rows }> = [];
    if (content.themes.length > 0) {
      const releases = yield* customThemes.releases(content.themes.map(({ release }) => release));
      edits.push({
        table: "rcs",
        edit: (rows) => [...rows, ...offerRows(rows, revision, releases)],
      });
    }
    for (const table of ["cds", "hps", "rps", "dcs"] as const) {
      if (content.products.some(({ kind }) => kind === PRODUCT_TABLES[table].kind))
        edits.push({ table, edit: (rows) => withTerms(rows, table, revision) });
    }
    const custom = yield* customThemes.publishedBy(publishedAt);
    if (custom.length > 0) {
      edits.push(
        { table: "tmd", edit: (rows) => [...rows, ...custom.map(themeRow)] },
        { table: "cdd", edit: (rows) => [...rows, ...custom.flatMap(cardRows)] },
        {
          table: "lcd",
          edit: (rows) => [...rows, ...custom.flatMap((theme) => textRows(rows, theme))],
        },
      );
    }
    return edits;
  });

  const build = Effect.fn("LiveTables.build")(function* (revision: Revision) {
    const tables = yield* Effect.forEach(
      yield* editsOf(revision),
      Effect.fnUntraced(function* ({ table, edit }) {
        const text = JSON.stringify(edit(yield* original(table)));
        return { table, version: checksum(text), file: encrypt(text) };
      }),
    );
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
