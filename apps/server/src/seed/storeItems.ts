import { Database } from "@sslo/database/Database";
import {
  artistPacks,
  bundles,
  groupMembers,
  profilePictures,
  profileSets,
  wallpapers,
} from "@sslo/database/schema";
import { Effect, Record, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { VOICE_COLUMNS } from "../content/artistPackTables.ts";
import { pathOf } from "./collectibles.ts";
import type { ContentKind } from "./kinds.ts";
import { TextRow } from "./missionEvents.ts";

const WallpaperRow = Schema.Struct({
  code: Schema.Int,
  groupID: Schema.Int,
  bgImageSmall: Schema.String,
  bgImageLarge: Schema.String,
});

/** How the shop listed a wallpaper. Both tables have the same numbers. */
const WallpaperStoreRow = Schema.Struct({
  code: Schema.Int,
  lobbyBgID: Schema.Int,
  sellType: Schema.Int,
  /** Such as "[Event] [x x] 'Wanna go' Wallpaper". The name that the game shows is wrong in some rows. */
  analyticsData: Schema.String,
});
const FREE = 3;

const PictureRow = Schema.Struct({
  code: Schema.Int,
  groupID: Schema.Int,
  /** The member of the group. */
  artistID: Schema.Int,
  /** The number of the set, or 0 for pictures that everyone has. */
  eventType: Schema.Int,
  profileImage: Schema.String,
});

/** Names of things that were sold together, which the sets of profile pictures are in with their number. */
const NameRow = Schema.Struct({ code: Schema.Int, name: Schema.NumberFromString });

const PackRow = Schema.StructWithRest(
  Schema.Struct({
    code: Schema.Int,
    /** The member of a group. */
    artist: Schema.Int,
    voiceUse: Schema.Boolean,
    signatureUse: Schema.Boolean,
    UIReadyBT: Schema.String,
    UIStartBT: Schema.String,
    UIMusicSeletBT: Schema.String,
  }),
  // The clips, which are in many columns
  [Schema.Record(Schema.String, Schema.Json)],
);

/** The game could choose between several clips, but no pack has more than one of each kind. */
const Clip = Schema.Tuple([Schema.String]);

const PackStoreRow = Schema.Struct({
  code: Schema.Int,
  artistPackID: Schema.Int,
  price: Schema.Int,
  productName: Schema.Int,
  productImage: Schema.String,
  descriptionImage: Schema.String,
});

/** The original wallpapers, sets of profile pictures and artist packs. None of its offers can come back as it was. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const tables = yield* Effect.all({
    wallpapers: readTable("lbg", WallpaperRow),
    wallpaperStore: readTable("lbs", WallpaperStoreRow),
    pictures: readTable("prd", PictureRow),
    names: readTable("cpy", NameRow),
    packs: readTable("atp", PackRow),
    packStore: readTable("ats", PackStoreRow),
    texts: readTable("lcd", TextRow),
  });
  const texts = new Map(tables.texts.map(({ code, enUS }) => [code, enUS?.trim()]));
  const textOf = (code: number | undefined) =>
    (code === undefined ? undefined : texts.get(code)) ?? "Unknown";

  const listed = new Map(tables.wallpaperStore.map((row) => [row.lobbyBgID, row]));
  yield* db.insert(wallpapers).values(
    tables.wallpapers.map(({ code, groupID, bgImageSmall, bgImageLarge }) => {
      const { analyticsData = "Unknown", sellType } = listed.get(code) ?? {};
      return {
        code,
        name: analyticsData
          .replace(/^\[(?:Event|Free)\] /, "")
          .replace(/ Wallpapa?er$/, "")
          .replace(/^&\]/, "[&]"),
        groupCode: groupID,
        smallPicture: pathOf(bgImageSmall),
        largePicture: pathOf(bgImageLarge),
        access: { kind: sellType === FREE ? ("free" as const) : ("reward" as const) },
      };
    }),
  );

  const names = new Map(tables.names.map(({ code, name }) => [code, name]));
  const sets = Map.groupBy(
    tables.pictures.filter(({ eventType }) => eventType !== 0),
    ({ eventType }) => eventType,
  );
  yield* db.insert(profileSets).values(
    Array.from(sets, ([code, [picture]]) => ({
      code,
      name: textOf(names.get(code)).replace(/(?: Profile (?:Set|Package))? Offer$/, ""),
      groupCode: picture?.groupID ?? 0,
    })),
  );
  yield* db.insert(profilePictures).values(
    [...sets.values()].flat().map(({ code, eventType, artistID, profileImage }) => ({
      code,
      setCode: eventType,
      memberCode: artistID,
      picture: pathOf(profileImage),
    })),
  );

  const members = yield* db.select().from(groupMembers);
  const artistOf = new Map(members.map(({ code, artistCode }) => [code, artistCode]));
  yield* db.insert(artistPacks).values(
    tables.packs.map((pack) => {
      const store = tables.packStore.find(({ artistPackID }) => artistPackID === pack.code);
      if (store === undefined) throw new Error(`artist pack ${pack.code} is not in the shop`);
      return {
        code: pack.code,
        name: textOf(store.productName),
        artistCode: artistOf.get(pack.artist) ?? 0,
        price: store.price,
        isOnSale: true,
        picture: pathOf(store.productImage),
        detailPicture: pathOf(store.descriptionImage),
        handwriting: {
          isUsed: pack.signatureUse,
          ready: pathOf(pack.UIReadyBT),
          start: pathOf(pack.UIStartBT),
          selectMusic: pathOf(pack.UIMusicSeletBT),
        },
        voice: {
          isUsed: pack.voiceUse,
          clips: Record.map(VOICE_COLUMNS, (column) => {
            const clip = pack[column];
            return Schema.is(Clip)(clip) ? pathOf(clip[0]) : null;
          }),
        },
      };
    }),
  );
});

export const storeItems = {
  name: "wallpapers, profile pictures and artist packs",
  tables: [wallpapers, profileSets, profilePictures, artistPacks, bundles],
  addOriginals,
  inCatalog: ["wallpapers", "profileSets", "artistPacks"],
} satisfies ContentKind;
