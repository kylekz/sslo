import { ActivityLog } from "@/lib/server/activityLog.server";
import { CalendarLibrary } from "@/lib/server/calendarLibrary.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { EdgeLibrary } from "@/lib/server/edgeLibrary.server";
import { EventLibrary } from "@/lib/server/eventLibrary.server";
import { GameTables } from "@/lib/server/gameTables.server";
import { Gifts } from "@/lib/server/gifts.server";
import { GroupLibrary } from "@/lib/server/groupLibrary.server";
import { MissionEventLibrary } from "@/lib/server/missionEventLibrary.server";
import { MissionLibrary } from "@/lib/server/missionLibrary.server";
import { NewsLibrary } from "@/lib/server/newsLibrary.server";
import { Pictures } from "@/lib/server/pictures.server";
import { PlayerDirectory } from "@/lib/server/playerDirectory.server";
import type { Refused } from "@/lib/server/refused.server";
import { SongFiles } from "@/lib/server/songFiles.server";
import { SongLibrary } from "@/lib/server/songLibrary.server";
import { StarPassLibrary } from "@/lib/server/starPassLibrary.server";
import { StoreLibrary } from "@/lib/server/storeLibrary.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { BunCrypto, BunServices } from "@effect/platform-bun";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { PICTURE_SIZES, type PictureKind } from "@sslo/content/pictures";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import {
  artists,
  cardDesigns,
  cardEdges,
  contentRevisions,
  groupMembers,
  groups,
  memberships,
  players,
  songs,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

export const PLUS = 1001;
export const HEEJIN = 1;
export const CHUU = 4;
export const HI_HIGH = 1001;
/** Themes that were only sold for some days. */
export const LIMITED = [2002, 1002, 3003, 4002];

/** The game's files are not in the repository, so tests only know one song. */
const GameTablesTest = Layer.succeed(GameTables, {
  products: [],
  songNames: new Map([[1001, "Hi High"]]),
  originalSongs: new Map([
    [
      1,
      {
        details: {
          trackNumber: 2,
          releasedOn: "2018-08-20",
          genre: 0,
          audio: "/hi_high.ogg",
          preview: "/hi_high_preview.ogg",
          easy: "/hi_high_4.seq",
          normal: "/hi_high_7.seq",
          hard: "/hi_high_13.seq",
          seconds: 88,
          easyNotes: 378,
          normalNotes: 537,
          hardNotes: 777,
        },
        look: { picture: "/album.png", colour: "#1c3f43", textColour: "#FFFFFF" },
      },
    ],
  ]),
  gameFile: () => undefined,
});

const faceOf = (name: string) => ({
  lettering: `/${name}.png`,
  portrait: `/${name}.png`,
  smallPlaceholder: `/${name}.png`,
  largePlaceholder: `/${name}.png`,
});

/**
 * The original game as the server copies it: one group with three members, a regular theme with a card of each, and
 * a few limited themes. Chuu is an artist without a group.
 */
const addOriginalGame = Effect.gen(function* () {
  const { db } = yield* Database;
  const names = ["HeeJin", "HyunJin", "HaSeul", "Chuu"];
  yield* db
    .insert(artists)
    .values(names.map((name, index) => ({ code: index + 1, name, ...faceOf(name) })));
  // The next artist gets the number after these
  yield* db.execute(sql`alter table ${artists} alter column code restart with 5`);
  yield* db.insert(groups).values({
    code: PLUS,
    name: "[+ +]",
    emblem: "/emblem.png",
    cover: "/cover.png",
    background: "/background.png",
  });
  yield* db.insert(groupMembers).values(
    names.slice(0, 3).map((name, position) => ({
      code: HEEJIN + position,
      groupCode: PLUS,
      artistCode: position + 1,
      position,
      ...faceOf(name),
    })),
  );
  yield* db.insert(songs).values({ code: 1, name: "Hi High", groupCode: PLUS });
  yield* db.insert(cardEdges).values({
    code: 0,
    name: "Basic",
    gradeC: "/c.png",
    gradeB: "/b.png",
    gradeA: "/a.png",
    gradeS: "/s.png",
    gradeR: "/r.png",
  });
  yield* db.insert(themeReleases).values([
    { id: HI_HIGH, isLimited: false, isReleased: true },
    ...LIMITED.map((id) => ({
      id,
      isLimited: true,
      tenOffer: 1,
      oneOffer: 2,
      isReleased: true,
      releasedAt: new Date(0),
    })),
  ]);
  yield* db.insert(themes).values(
    [HI_HIGH, ...LIMITED].map((code) => ({
      code,
      releaseId: code,
      name: `Theme ${code}`,
      groupCode: PLUS,
      edgesCode: 0,
      smallName: "/small.png",
      largeName: "/large.png",
    })),
  );
  const design = (themeCode: number, position: number, isPrism: boolean) => ({
    code: themeCode * 10 + position + (isPrism ? 5 : 0),
    themeCode,
    memberCode: HEEJIN + position,
    isPrism,
    smallPicture: "/small.png",
    largePicture: "/large.png",
  });
  yield* db
    .insert(cardDesigns)
    .values(
      [0, 1, 2].flatMap((position) => [
        design(HI_HIGH, position, true),
        ...[HI_HIGH, ...LIMITED].map((theme) => design(theme, position, false)),
      ]),
    );
  const { catalog } = yield* readCatalog();
  yield* db
    .insert(contentRevisions)
    .values({ content: ORIGINAL_CONTENT, catalog, publishedAt: new Date(0) });
});

export const TestPanel = Layer.mergeAll(
  CalendarLibrary.layer,
  ContentEditor.layer,
  EdgeLibrary.layer,
  EventLibrary.layer,
  Gifts.layer,
  GroupLibrary.layer,
  MissionEventLibrary.layer,
  MissionLibrary.layer,
  PlayerDirectory.layer,
  SongLibrary.layer,
  StarPassLibrary.layer,
  StoreLibrary.layer,
  ThemeLibrary.layer,
).pipe(
  Layer.provideMerge(NewsLibrary.layer),
  Layer.provideMerge(Layer.mergeAll(Pictures.layer, SongFiles.layer)),
  Layer.provideMerge(Layer.mergeAll(ActivityLog.layer, Draft.layer, GameTablesTest)),
  Layer.provideMerge(Layer.effectDiscard(Effect.andThen(Database.migrate, addOriginalGame))),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

export const addAdmin = Effect.fnUntraced(function* (username: string) {
  const { db } = yield* Database;
  const [admin] = yield* db
    .insert(memberships)
    .values({ username, passwordHash: "unused", isAdmin: true })
    .returning({ id: memberships.id, username: memberships.username });
  return admin ?? (yield* Effect.die("insert returned nothing"));
});

export const addPlayer = Effect.fnUntraced(function* (
  nickname: string | null,
  values: Partial<typeof players.$inferInsert> = {},
) {
  const { db } = yield* Database;
  const [player] = yield* db
    .insert(players)
    .values({ nickname, ...values })
    .returning();
  return player ?? (yield* Effect.die("insert returned nothing"));
});

/** The first bytes of a PNG file, which is as far as the server looks. */
export const png = (
  kind: PictureKind,
  content: number,
  size: { readonly width: number; readonly height: number } = PICTURE_SIZES[kind],
): Uint8Array => {
  const file = new Uint8Array(40);
  file.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = new DataView(file.buffer);
  header.setUint32(16, size.width);
  header.setUint32(20, size.height);
  file[39] = content;
  return file;
};

/** The first and the last page of an Ogg Vorbis file, without any sound. */
export const ogg = (seconds: number, content = 0): Uint8Array => {
  const file = new Uint8Array(200);
  const view = new DataView(file.buffer);
  const write = (text: string, at: number) => file.set(new TextEncoder().encode(text), at);
  write("OggS", 0);
  file[26] = 1;
  write("\u0001vorbis", 28);
  file[39] = 2;
  view.setUint32(40, 44_100, true);
  write("OggS", 120);
  view.setBigInt64(126, BigInt(seconds * 44_100), true);
  file[199] = content;
  return file;
};

export const reasonOf = <A, R>(change: Effect.Effect<A, Refused, R>) =>
  Effect.map(Effect.flip(change), ({ reason }) => reason);

export const errorOf = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>,
) => Effect.map(Effect.flip(effect), (error) => error._tag);
