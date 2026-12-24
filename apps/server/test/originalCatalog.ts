import type { AttendanceCalendar } from "@sslo/content/calendars";
import {
  type CardDesign,
  type GameCatalog,
  type Member,
  type Song,
  SONG_CODES,
} from "@sslo/content/catalog";
import type { CollectingEvent } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { EventMission, MissionEvent, PassMission } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import type { PassLevel, StarPass } from "@sslo/content/passes";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { NO_CLIPS, type Wallpaper, type WallpaperAccess } from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { DateTime, Effect } from "effect";

const NAMES = [
  "HeeJin",
  "HyunJin",
  "HaSeul",
  "YeoJin",
  "ViVi",
  "Kim Lip",
  "JinSoul",
  "Choerry",
  "Yves",
  "Go Won",
  "Olivia Hye",
];

const design = (code: number, member: number, isPrism: boolean): CardDesign => ({
  code,
  member,
  isPrism,
  small: `/s_${code}.png`,
  large: `/l_${code}.png`,
});

export const member = (code: number, artist: number): Member => ({
  code,
  artist,
  lettering: `/lettering_${artist}.png`,
  portrait: `/portrait_${code}.png`,
  smallPlaceholder: `/empty_s_${code}.png`,
  largePlaceholder: `/empty_l_${code}.png`,
});

const theme = (code: number, name: string) => ({
  code,
  name,
  group: 1001,
  edges: 0,
  smallName: `/name_s_${code}.png`,
  largeName: `/name_l_${code}.png`,
});

export const wallpaper = (code: number, access: WallpaperAccess): Wallpaper => ({
  code,
  name: `Wallpaper ${code}`,
  group: 1001,
  small: `/bg_s_${code}.png`,
  large: `/bg_l_${code}.png`,
  access,
});

const NOTHING_FOR_THE_SHOP = {
  tenOffer: null,
  oneOffer: null,
  tenPicture: null,
  onePicture: null,
  backdrop: null,
};

/** The same cards as in CatalogTest, the way the server copies them from the game's files. */
export const ORIGINAL_CATALOG: GameCatalog = {
  artists: NAMES.map((name, index) => ({
    code: index + 1,
    name,
    birthday: "2000-10-19",
    debutedOn: "2016-10-05",
    debutAlbum: name,
  })),
  groups: [
    {
      code: 1001,
      name: "[+ +]",
      emblem: "/emblem.png",
      cover: "/cover.png",
      background: "/background.png",
      album: null,
      members: NAMES.map((_, index) => member(index + 1, index + 1)),
    },
  ],
  edges: [
    {
      code: 0,
      name: "Basic",
      pictures: { C: "/c.png", B: "/b.png", A: "/a.png", S: "/s.png", R: "/r.png" },
    },
  ],
  releases: [
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1001,
      isLimited: false,
      releasedAt: null,
      themes: [
        {
          ...theme(1001, "Hi High"),
          cards: NAMES.flatMap((_, index) => [
            design(1001 + index, index + 1, false),
            design(1101 + index, index + 1, true),
          ]),
        },
      ],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1002,
      isLimited: false,
      releasedAt: null,
      themes: [
        {
          ...theme(1002, "favOriTe"),
          cards: NAMES.map((_, index) => design(1201 + index, index + 1, false)),
        },
      ],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 1003,
      isLimited: true,
      releasedAt: 0,
      themes: [{ ...theme(1003, "HEAT"), cards: [design(1301, 1, false)] }],
    },
    {
      ...NOTHING_FOR_THE_SHOP,
      id: 7002,
      isLimited: true,
      tenOffer: 1387,
      oneOffer: 1388,
      releasedAt: 0,
      themes: [7002, 7003].map((code, index) => ({
        ...theme(code, `Theme ${code}`),
        cards: [design(7201 + index * 100, 1, false), design(7202 + index * 100, 1, true)],
      })),
    },
  ],
  songs: [{ code: 1, name: "Hi High", group: 1001, isHidden: false, details: null }],
  events: [],
  missions: ORIGINAL_MISSIONS,
  wallpapers: [
    ...Array.from({ length: 11 }, (_, index) => wallpaper(1001 + index, { kind: "free" })),
    wallpaper(1012, { kind: "reward" }),
  ],
  profileSets: [
    {
      code: 25_005,
      name: "HEAT",
      group: 1001,
      pictures: [1, 2].map((id) => ({ code: 1011 + id, member: id, picture: `/heat_${id}.png` })),
    },
  ],
  artistPacks: [
    {
      code: 7,
      name: "HeeJin ARTIST PACK",
      artist: 1,
      price: 100,
      isOnSale: true,
      picture: "/pack.png",
      detailPicture: "/pack_details.png",
      handwriting: { isUsed: true, ready: "/r.png", start: "/s.png", selectMusic: "/m.png" },
      voice: { isUsed: true, clips: { ...NO_CLIPS, preview: "/hello.ogg", ready: "/ready.ogg" } },
    },
  ],
  bundles: [],
  news: [],
};

/** Publishes the original game, as the server does when it starts for the first time. */
export const publishOriginal = Effect.gen(function* () {
  const { db } = yield* Database;
  yield* db
    .insert(contentRevisions)
    .values({ content: ORIGINAL_CONTENT, catalog: ORIGINAL_CATALOG, publishedAt: new Date(0) });
});

/** Publishes something now. Returns the number of the publication. */
export const publish = Effect.fnUntraced(function* (
  content: GameContent,
  catalog: GameCatalog = ORIGINAL_CATALOG,
) {
  const { db } = yield* Database;
  const publishedAt = DateTime.toDateUtc(yield* DateTime.now);
  const [revision] = yield* db
    .insert(contentRevisions)
    .values({ content, catalog, publishedAt })
    .returning({ id: contentRevisions.id });
  return revision?.id ?? (yield* Effect.die("insert returned nothing"));
});

/** A song from the panel, with ten notes on easy. */
export const GODDESS = {
  code: SONG_CODES.first,
  name: "Goddess",
  group: 1001,
  isHidden: false,
  details: {
    trackNumber: 4,
    releasedOn: "2025-06-13",
    genre: 0,
    audio: "/custom/audio.ogg",
    preview: "/custom/preview.ogg",
    easy: "/custom/easy.seq",
    normal: "/custom/normal.seq",
    hard: "/custom/hard.seq",
    seconds: 60,
    easyNotes: 10,
    normalNotes: 349,
    hardNotes: 616,
  },
} satisfies Song;

/** An event with cheap boxes that always hold the same. */
export const CANDLES: CollectingEvent = {
  kind: "collecting",
  code: 2,
  name: { english: "Candle Collecting", korean: "캔들 모으기" },
  item: { english: "Candle", korean: null },
  description: { english: "Event Period : {period}", korean: "이벤트 기간 : {period}" },
  help: { english: "Collect candles!\n{period}", korean: null },
  itemPicture: "/candle.png",
  background: "/candles.png",
  banner: "/banner.png",
  normalBox: {
    price: 7,
    contents: [
      { weight: 1, prize: { kind: "currency", currency: "rhythm_point", quantity: 1_000 } },
    ],
  },
  premiumBox: {
    price: 30,
    diamonds: 50,
    hours: 8,
    perDay: 5,
    contents: [
      {
        weight: 1,
        prize: { kind: "pack", pack: "premium", pool: { kind: "regular" }, size: 5 },
      },
    ],
  },
};

const eventMission = (
  code: number,
  goal: EventMission["goal"],
  mission: Partial<EventMission> = {},
): EventMission => ({
  code,
  title: { english: "Song Clear", korean: "곡 클리어" },
  text: { english: `Mission ${code}`, korean: null },
  reward: { kind: "currency", currency: "rhythm_point", quantity: 100 },
  link: null,
  goal,
  ...mission,
});

/** An event with two tabs, a bonus for the first one and one for everything. */
export const PLAY_MISSIONS: MissionEvent = {
  kind: "missions",
  code: 8,
  name: { english: "Play Missions", korean: "플레이 미션" },
  help: { english: "Event Period : {period}", korean: "이벤트 기간 : {period}" },
  banner: "/play.png",
  footer: "/play_footer.png",
  backdrop: "/play_backdrop.png",
  footerTitle: { english: "Event Reward", korean: "이벤트 보상" },
  tabs: [
    {
      title: { english: "Mission 1", korean: "미션 1" },
      description: { english: "Play!", korean: null },
      background: "/play_1.png",
      missions: [
        eventMission(
          101,
          { ...NEW_GOALS.songs, songs: { kind: "song", song: 1 }, count: 2 },
          {
            text: { english: "Clear song {count} times (any mode)", korean: null },
            link: { kind: "songs", songs: { kind: "song", song: 1 }, difficulty: 2 },
          },
        ),
        eventMission(102, { ...NEW_GOALS.songs, minScore: 1_000_000, count: 1 }),
        eventMission(
          103,
          { kind: "missions", of: "tab", count: "all" },
          {
            text: { english: "Clear all {count} missions above", korean: null },
            reward: { kind: "background", code: 1012 },
          },
        ),
      ],
    },
    {
      title: { english: "Mission 2", korean: "미션 2" },
      description: { english: "Collect!", korean: null },
      background: "/play_2.png",
      missions: [
        eventMission(
          104,
          { ...NEW_GOALS.cards, count: 5 },
          { link: { kind: "shop", tab: "limited_packs" } },
        ),
        eventMission(
          105,
          { kind: "missions", of: "event", count: "all" },
          {
            reward: {
              kind: "single_cards",
              pool: { kind: "regular" },
              grade: 4,
              isPrism: false,
              quantity: 1,
            },
          },
        ),
      ],
    },
  ],
};

const passMission = (
  code: number,
  goal: PassMission["goal"],
  points: number,
  text = `Pass mission ${code}`,
): PassMission => ({
  code,
  title: { english: "Song Clear", korean: "곡 클리어" },
  text: { english: text, korean: null },
  goal,
  points,
  link: null,
});

const passLevel = (level: Partial<PassLevel> = {}): PassLevel => ({
  points: 100,
  free: { kind: "currency", currency: "rhythm_point", quantity: 1_000 },
  premium: { kind: "currency", currency: "diamond", quantity: 20 },
  preview: null,
  ...level,
});

/**
 * A star pass with twelve levels of 100 points each. Every day gives 50 points for a song and 30 for the attendance
 * reward, the first week 200 for two songs, and the second week 300 for five cards.
 */
export const PLAY_PASS: StarPass = {
  kind: "star_pass",
  code: 4,
  name: { english: "Play Star Pass", korean: "플레이 스타 패스" },
  help: { english: "Event Period : {period}", korean: "이벤트 기간 : {period}" },
  banner: "/pass.png",
  preview: "/pass_best.png",
  shopPicture: "/pass_shop.png",
  levelPrice: 100,
  premiumPrice: 1_000,
  levels: [
    passLevel(),
    // Not every level has something for everyone
    passLevel({ free: null }),
    passLevel({
      free: { kind: "pack", pack: "normal", pool: { kind: "regular" }, size: 5 },
      preview: "/pass_pack.png",
    }),
    ...Array.from({ length: 8 }, () => passLevel()),
    passLevel({ premium: { kind: "card_choice", selector: 30_060 } }),
  ],
  daily: Array.from({ length: 7 }, (_, weekday) => [
    passMission(300 + weekday, { ...NEW_GOALS.songs, count: 1 }, 50, "Clear song {count} time"),
    passMission(310 + weekday, { ...NEW_GOALS.attendance, count: 1 }, 30),
  ]),
  weekly: [
    [passMission(320, { ...NEW_GOALS.songs, count: 2 }, 200)],
    [passMission(321, { ...NEW_GOALS.cards, count: 5 }, 300)],
  ],
};

/** A calendar with four days, one of which gives two things. */
export const PLAY_CALENDAR: AttendanceCalendar = {
  kind: "calendar",
  code: 6,
  name: { english: "Play Attendance", korean: "플레이 출석" },
  description: { english: "Come back!\n{period}", korean: "이벤트 기간 {period}" },
  help: { english: "Event Period {period}", korean: null },
  days: [
    [{ kind: "currency", currency: "diamond", quantity: 15 }],
    [
      { kind: "currency", currency: "rhythm_point", quantity: 2_000 },
      { kind: "pack", pack: "normal", pool: { kind: "regular" }, size: 5 },
    ],
    [{ kind: "single_cards", pool: { kind: "regular" }, grade: 3, isPrism: false, quantity: 1 }],
    [{ kind: "card_choice", selector: 30_060 }],
  ],
};
