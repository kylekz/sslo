import { Schema } from "effect";

/** The columns we read. All others are passed on as they are. */
const Row = Schema.StructWithRest(
  Schema.Struct({
    code: Schema.Int,
    descriptionImage: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  [Schema.Record(Schema.String, Schema.Json)],
);
export type Row = typeof Row.Type;

export const Rows = Schema.fromJsonString(Schema.Array(Row));
export type Rows = typeof Rows.Type;

export type Columns = Readonly<Record<string, Schema.Json>>;

/** The tables the admin panel changes, by the client's short file name. */
export const TABLES = {
  rcs: "RecommendStoreData",
  cds: "CardStoreData",
  hps: "HeadphoneStoreData",
  rps: "RhythmPointStoreData",
  dcs: "SpecialStoreData",
  atd: "ArtistData",
  grd: "GroupData",
  ttd: "ThemeTypeData",
  tmd: "ThemeData",
  cdd: "CardData",
  msd: "MusicData",
  emt: "EventManagementData",
  cet: "CollectEventData",
  emd: "EventMissionData",
  sps: "StarPassData",
  spi: "StarPassStoreData",
  fpr: "FreePassRewardData",
  ppr: "PremiumPassRewardData",
  pms: "PassMissionData",
  smp: "StoreMenuData",
  mss: "MissionData",
  lcd: "LocaleData",
} as const;
export type Table = keyof typeof TABLES;

export type Edit = { readonly table: Table; readonly edit: (rows: Rows) => Rows };

/** A text for the game. Most are the same in all languages, because the panel only asks for one. */
export type NewText = {
  readonly code: number;
  readonly text: string;
  readonly korean?: string;
};

/** The client needs every row at login, so a product is hidden by starting its sale in 2100. */
export const NEVER = 4_102_444_800_000;

export const checksum = (text: string): number => Bun.hash.crc32(text) & 0x7fffffff;

/** Finds the address of a picture from its path. */
export type AddressOf = (path: string) => string;

/** Changes some columns, or returns the same row if they already have these values. */
export const change = (row: Row, columns: Columns): Row =>
  Object.entries(columns).some(([column, value]) => row[column] !== value)
    ? { ...row, ...columns }
    : row;

/** Texts from the admin panel start here, far above the game's own. */
const FIRST_TEXTS = {
  theme: 400_000_000,
  group: 410_000_000,
  artist: 420_000_000,
  song: 430_000_000,
  /** By the game's number for a run of an event, because the texts name its dates. */
  event: 440_000_000,
};

const TEXTS_EACH = 10;

/** The number of a text. Each theme, group, artist, song and run of an event has room for ten. */
export const textCode = (kind: keyof typeof FIRST_TEXTS, code: number, index = 0): number =>
  FIRST_TEXTS[kind] + code * TEXTS_EACH + index;
