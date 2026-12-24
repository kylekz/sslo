import type { EventText } from "@sslo/content/texts";
import { Schema } from "effect";
import type { Content } from "../http/Content.ts";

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
  amt: "AttendanceManagementData",
  eat: "EventAttendanceData",
  cad: "ComebackAttendanceData",
  lbg: "LobbyBgData",
  lbs: "LobbyBgStoreData",
  prd: "ProfileData",
  atp: "ArtistPackData",
  ats: "ArtistStoreData",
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

/** What a kind of content changes: rows, and the texts they refer to, which are all in one table. */
export type EditsAndTexts = {
  readonly edits: ReadonlyArray<Edit>;
  readonly texts: ReadonlyArray<NewText>;
};

/** Players in Korean see the English text where nobody has translated it. */
export const newText = (code: number, { english, korean }: EventText): NewText => ({
  code,
  text: english,
  korean: korean ?? english,
});

export const byCode = <A extends { readonly code: number }>(rows: ReadonlyArray<A>) =>
  new Map(rows.map((row) => [row.code, row]));

/** The client needs every row at login, so a product is hidden by starting its sale in 2100. */
export const NEVER = 4_102_444_800_000;

export const checksum = (text: string): number => Bun.hash.crc32(text) & 0x7fffffff;

/** Finds the address of a picture from its path. */
export type AddressOf = (path: string) => string;

/** Where the game downloads its files from. `context` lists what it knows already, with this address among it. */
export const downloadAddresses = ({ context }: Content["Service"]["assetContext"]) => {
  const base = context.CdnAddress?.file ?? "";
  /** The game keeps a picture under the number of its card, and only asks again when the one after ?v= changes. */
  const addressOf: AddressOf = (path) => {
    const url = new URL(path.slice(1), base);
    url.searchParams.set("v", `${checksum(path)}`);
    return url.href;
  };
  return { base, addressOf };
};

/** Replaces rows by their number, and adds the ones that are new. */
export const putRows =
  (
    puts: ReadonlyArray<readonly [code: number, put: Put]>,
    removed: ReadonlySet<number> = new Set(),
  ) =>
  (rows: Rows): Rows => {
    const known = new Set(rows.map(({ code }) => code));
    const byRow = new Map(puts);
    return [
      ...rows
        .filter(({ code }) => !removed.has(code))
        .map((row) => byRow.get(row.code)?.(row) ?? row),
      ...puts.flatMap(([code, put]) => (known.has(code) ? [] : [put(undefined)])),
    ];
  };

/** Changes some columns, or returns the same row if they already have these values. */
export const change = (row: Row, columns: Columns): Row =>
  Object.entries(columns).some(([column, value]) => row[column] !== value)
    ? { ...row, ...columns }
    : row;

/** Makes the new version of a row, or a whole row for something that is not in the game's files. */
export type Put = (row: Row | undefined) => Row;

/** Texts from the admin panel start here, far above the game's own. */
const FIRST_TEXTS = {
  theme: 400_000_000,
  group: 410_000_000,
  artist: 420_000_000,
  song: 430_000_000,
  /** By the game's number for a run of an event, because the texts name its dates. */
  event: 440_000_000,
  wallpaper: 460_000_000,
  profilePicture: 461_000_000,
  bundle: 462_000_000,
  artistPack: 463_000_000,
};

const TEXTS_EACH = 10;

/** The number of a text. Each thing has room for ten. */
export const textCode = (kind: keyof typeof FIRST_TEXTS, code: number, index = 0): number =>
  FIRST_TEXTS[kind] + code * TEXTS_EACH + index;
