/** What the game's data tables are called, how they are encrypted, and which files they make the game download. */
import { Schema, Struct } from "effect";
import { createCipheriv, createDecipheriv, createHash } from "node:crypto";
import { join } from "node:path";
import { APP } from "./folders.ts";

/** Every table 3.12.4 registers a parser for, in its order, with the client's short file name. */
export const TABLES = {
  ComebackAttendanceData: "cad",
  GameConfigData: "gcd",
  LanguageData: "lgd",
  LocaleData: "lcd",
  LocalePopupData: "lpd",
  ExtraResourceData: "erd",
  ThemeData: "tmd",
  ThemeTypeData: "ttd",
  ArtistData: "atd",
  ArtistTypeData: "att",
  MajorGroupData: "mgd",
  GroupData: "grd",
  ProfileData: "prd",
  MusicData: "msd",
  CardGradeBonusData: "cgd",
  CardBalanceData: "cbd",
  CardData: "cdd",
  CardSellData: "csd",
  CardIntensifyData: "cid",
  SelectCardData: "scd",
  CommonData: "cmm",
  InputCharRangeData: "icd",
  HiddenGameData: "hgd",
  LeagueWeeklyInfoData: "lwi",
  LeagueWeeklyRewardData: "lwr",
  DalcomStageRewardData: "slr",
  NpcData: "npd",
  AttendanceData: "add",
  AttendanceConsecutiveData: "acd",
  SpecialUserData: "sur",
  PrismData: "pis",
  MyRecordData: "mrc",
  WorldRecordData: "wrc",
  LiveThemeData: "ltd",
  LiveThemeGifData: "ltg",
  LiveThemeCardData: "ltc",
  LiveThemeSoundData: "lto",
  LiveThemePackageData: "ltp",
  CollectionAchievementData: "cac",
  CollectionPointData: "cap",
  LobbyBgData: "lbg",
  LobbyBgStoreData: "lbs",
  StarPassData: "sps",
  StarPassStoreData: "spi",
  PremiumPassRewardData: "ppr",
  FreePassRewardData: "fpr",
  PassMissionData: "pms",
  ArtistPackData: "atp",
  ArtistStoreData: "ats",
  HelpData: "gde",
  MyStoreData: "mse",
  MyStoreInfoData: "msI",
  CardPackYearData: "cpy",
  CardStoreData: "cds",
  CardInvenExpandStoreData: "ces",
  HeadphoneStoreData: "hps",
  RhythmPointStoreData: "rps",
  RecommendStoreData: "rcs",
  SpecialStoreData: "dcs",
  CashPurchaseEventData: "ced",
  UpdateNoticeData: "und",
  WordFilterData: "wfd",
  PopupStoreData: "sts",
  CollectEventData: "cet",
  MissionDetailData: "mdd",
  MissionData: "mss",
  EventMissionData: "emd",
  EventManagementData: "emt",
  PopupHelpData: "php",
  DiamondStoreData: "dis",
  FreeDiamondStoreData: "fds",
  PointRewardData: "pre",
  StoreMenuData: "smp",
  StoreHomeData: "shomep",
  EventAttendanceData: "eat",
  AttendanceManagementData: "amt",
  PlaytimeAttendanceData: "pta",
  EventSelectCardData: "smesc",
  SpecialTypeData: "spt",
  ShareHashtagData: "sht",
  MusicContentsTabData: "mct",
  MusicContentsData: "mc",
} as const;
export type TableName = keyof typeof TABLES;
export type ShortName = (typeof TABLES)[TableName];
export const TABLE_NAMES = Struct.keys(TABLES);

const Row = Schema.StructWithRest(Schema.Struct({ code: Schema.Int }), [
  Schema.Record(Schema.String, Schema.Json),
]);
export type Row = typeof Row.Type;
const decodeRows = Schema.decodeUnknownSync(Schema.Array(Row));

/** The client may tell 7.0 from 7, so numbers that JavaScript would write differently keep their text. */
export const parseRows = (table: string): ReadonlyArray<Row> =>
  decodeRows(
    JSON.parse(table, (_column, value: Schema.Json, { source }) =>
      // Only numbers and other single values have a source
      source !== undefined && Number.isFinite(value) && JSON.stringify(value) !== source
        ? JSON.rawJSON(source)
        : value,
    ),
  );

/** How the client turns a table column into downloads and into names in its cache. */
interface Media {
  readonly folder: string;
  /** Added to the URL's file name -> added to the row's code to name the cached file. */
  readonly names: Readonly<Record<string, string>>;
  readonly extension: string;
}
const PICTURE = ".i.bytes";

const image = (folder: string, suffix = ""): Media => ({
  folder: `asodhsg/${folder}`,
  names: { "": suffix },
  extension: PICTURE,
});
const localized = (folder: string, before = "", after = ""): Media => ({
  folder: `asodhsg/${folder}`,
  names: { _enUS: `${before}_en${after}`, _koKR: `${before}_ko${after}` },
  extension: PICTURE,
});
const cardEdge = (large: string, small: string, collection: string, zoom: string): Media => ({
  folder: "asodhsg/aoeiwhslc/uhex",
  names: { _Large: large, _Small: small, _Collection: collection, _Zoom: zoom },
  extension: PICTURE,
});
const store = (folder: string) => ({
  productImage: localized(folder),
  productBgImage: localized(folder, "", "_s"),
});

export const LIVE_THEME = "zxczvxcvewg/awegawe";

/** Read from the *Path getters of the client's *Control.Data classes. */
const COLUMNS = {
  atd: {
    nameImage: image("vhydigygvd"),
    nameImageZoom: image("vhydigygvd", "_z"),
    profileImage: image("xcvzbnsdosi"),
    emptyImageSmall: image("sdhgauwehdnu", "_s"),
    emptyImageLarge: image("sdhgauwehdnu", "_l"),
  },
  atp: {
    UIReadyBT: image("holkjb", "_rb"),
    UIStartBT: image("holkjb", "_sb"),
    UIMusicSeletBT: image("holkjb", "_mb"),
  },
  ats: { productImage: image("yhntgb", "_p"), descriptionImage: image("iuygbcoq", "_d") },
  cdd: {
    cardImageSmall: image("wadceg", "_s"),
    cardImageLarge: image("wadceg", "_l"),
    cardImageLargeRemove: image("wadceg", "_r"),
    zoomUpCardImage: image("wadceg", "_zui"),
    zoomUpCardVideoPreview: image("wadceg", "_zuvp"),
  },
  cds: {
    productImage: localized("wehgswoi/wadceg"),
    productBgImage: localized("wehgswoi/jklfds", "", "_s"),
  },
  ced: store("iuhfdsxckjcxn"),
  ces: store("wehgswoi/mnmcnxmnmnjfh"),
  cet: { eventItemImage: image("ehhxhxhxhaha/dhxaz"), eventBgImage: image("ehhxhxhxhaha/ygcyxha") },
  dcs: {
    productImage: localized("wehgswoi/uybhjsdhsvb"),
    productBgImage: localized("wehgswoi/trfvgytrf", "", "_s"),
  },
  dis: store("wehgswoi/zjhxcvasd"),
  emt: {
    eventImageMain: localized("tgnbf"),
    eventImageHead: localized("tgnbf", "_h"),
    eventImageTail: localized("tgnbf", "_t"),
    eventImageTailbg: localized("tgnbf", "_t_bg"),
  },
  grd: { bestCardbookImage: image("foewghkc"), emblemImage: image("aweoijs") },
  hps: store("wehgswoi/hnu"),
  lbg: { bgImageSmall: image("weoihxd", "_s"), bgImageLarge: image("weoihxd", "_l") },
  ltc: {
    emptyImageSmall: image(LIVE_THEME, "_es"),
    emptyImageLarge: image(LIVE_THEME, "_el"),
    liveThemeImageSmall: image(LIVE_THEME, "_s"),
    liveThemeImageLarge: image(LIVE_THEME, "_l"),
    artistBgImage: image(LIVE_THEME, "_bg"),
  },
  mgd: { emblemImage: image("aweoijs") },
  msd: {
    album: image("woeiurty"),
    image: image("hcxjx"),
    sound: { folder: "dslkjfsdalhh", names: { "": "" }, extension: ".a.bytes" },
    previewSound: {
      folder: "dslkjfsdalhh/asdlkasdqoweirypqwier",
      names: { "": "" },
      extension: ".a.bytes",
    },
    seqEasy: { folder: "aweid", names: { "": "_4" }, extension: ".seq" },
    seqNormal: { folder: "aweid", names: { "": "_7" }, extension: ".seq" },
    seqHard: { folder: "aweid", names: { "": "_13" }, extension: ".seq" },
  },
  mse: { productBgImage: localized("wehgswoi/nvbcn") },
  pis: { prismImageSmall: image("uhg", "_s"), prismImageLarge: image("uhg", "_l") },
  ppr: { previewImage: localized("eoijsl") },
  prd: { profileImage: image("halwuiefjs") },
  rcs: {
    ...store("wehgswoi/tyhjnvftyg"),
    descriptionImage: localized("wehgswoi/tyhjnvftyg", "", "_s_d"),
  },
  rps: store("wehgswoi/ewsxvccewfd"),
  scd: { productImage: image("plqaplqdkqpk") },
  shomep: {
    bannerContentsKR: image("wehgswoi/hufevcz/kr"),
    bannerContentsUS: image("wehgswoi/hufevcz/us"),
  },
  smesc: { productImage: image("dlqpsxmplqaplqdkqpk") },
  smp: {
    bannerContentsKR: image("wehgswoi/oihweg/kr"),
    bannerContentsUS: image("wehgswoi/oihweg/us"),
  },
  spi: { productImage: localized("wehnshdk") },
  sts: { productImage: localized("wehgswoi/trfvgytrf") },
  tmd: {
    nameImageSmall: image("agewfcbxhaa", "_s"),
    nameImageLarge: image("agewfcbxhaa", "_l"),
    nameImageZoom: image("agewfcbxhaa", "_z"),
  },
  // The client's own names for grades C and B lack some underscores
  ttd: {
    gradeC: cardEdge("c_l", "_c_s", "_c_c", "_c_z"),
    gradeB: cardEdge("b_l", "b_s", "b_c", "_b_z"),
    gradeA: cardEdge("_a_l", "_a_s", "_a_c", "_a_z"),
    gradeS: cardEdge("_s_l", "_s_s", "_s_c", "_s_z"),
    gradeR: cardEdge("_r_l", "_r_s", "_r_c", "_r_z"),
  },
} satisfies Partial<Record<ShortName, Readonly<Record<string, Media>>>>;

/** The original CDNs, and the address the fan build replaced one of them with. */
const CDN_HOST =
  /https?:\/\/(?:127\.0\.0\.1:8080\/cdn|(?:d3exy8s96shf22|ddlptvlpr3a8n|d13i7sjdvvio90|d2hl696dqqmbgp)\.cloudfront\.net)(?=\/)/g;
const ADDRESS = /https?:\/\/[^\s"\\]+/g;

export const isOnCdn = (url: string): boolean => url.search(CDN_HOST) === 0;
export const moveCdn = (text: string, address: string): string =>
  text.replaceAll(CDN_HOST, () => address);
/** The path of a download, which is also its place in the dump. */
export const cdnPath = (url: string): string =>
  decodeURIComponent(new URL(moveCdn(url, ""), "http://cdn").pathname);

export interface Download {
  /** The table and the column that lead to it. */
  readonly category: string;
  readonly url: string;
  /** What the client calls the file in its cache, if we know. */
  readonly cacheName: string | undefined;
}

/** Mirrors the client, which only renames images that carry a version. */
const variant = (url: string, suffix: string): string =>
  url.replaceAll(/\.(png\?v=)/gi, (_, ending) => `${suffix}.${ending}`);

const columnsOf = (table: ShortName): ReadonlyMap<string, Media> =>
  new Map(Object.entries(Object.entries(COLUMNS).find(([name]) => name === table)?.[1] ?? {}));

/** Every file the client may request because of a table. */
export const downloadsOf = (
  table: ShortName,
  rows: ReadonlyArray<Row>,
): ReadonlyArray<Download> => {
  const columns = columnsOf(table);
  return rows.flatMap((row) =>
    Object.entries(row).flatMap(([column, value]): ReadonlyArray<Download> => {
      const category = `${table}.${column}`;
      const media = columns.get(column);
      // Everything else in these columns is null
      if (media !== undefined)
        return Schema.is(Schema.NonEmptyString)(value)
          ? Object.entries(media.names).map(([ending, suffix]) => ({
              category,
              url: variant(value, ending),
              cacheName: `${media.folder}/${row.code}${suffix}${media.extension}`,
            }))
          : [];
      return Array.from(JSON.stringify(value).matchAll(ADDRESS), ([url]) => ({
        category,
        url,
        cacheName: undefined,
      }));
    }),
  );
};

const KEY_HASH = "fc27d0f4ed91044071d03be14292199e566e09790154166055280b8544900671";

/** The tables are encrypted with a string of the game. This finds it by its hash. */
export const findKey = async (): Promise<string> => {
  const file = Bun.file(join(APP, "base/assets/bin/Data/Managed/Metadata/global-metadata.dat"));
  if (!(await file.exists())) throw new Error("The game is not unpacked yet. Run the setup first");
  const metadata = Buffer.from(await file.arrayBuffer());
  // The strings of the code: where their list begins, its size in bytes, and where their text begins
  const [list, size, text] = [8, 12, 16].map((position) => metadata.readInt32LE(position));
  if (list === undefined || size === undefined || text === undefined) throw new Error("no strings");
  for (let position = list; position < list + size; position += 8) {
    const start = text + metadata.readInt32LE(position + 4);
    const key = metadata.subarray(start, start + metadata.readUInt32LE(position));
    if (key.length === 32 && createHash("sha256").update(key).digest("hex") === KEY_HASH)
      return key.toString();
  }
  throw new Error("The key of the tables is not in the game. Is this version 3.12.4?");
};

const ALGORITHM = "aes-256-ecb";

export const encryptTable = (key: string, table: string): string => {
  const cipher = createCipheriv(ALGORITHM, key, null);
  return cipher.update(table, "utf8", "base64") + cipher.final("base64");
};

export const decryptTable = (key: string, table: string): string => {
  const cipher = createDecipheriv(ALGORITHM, key, null);
  return cipher.update(table, "base64", "utf8") + cipher.final("utf8");
};
