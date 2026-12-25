import { Context, Effect, FileSystem, Layer } from "effect";
import { AppConfig } from "../src/AppConfig.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import type { Json, JsonObject } from "../src/json.ts";
import { CatalogTest } from "./CatalogTest.ts";
import { ConfigTest } from "./TestApp.ts";

export const CDN = "http://cdn.example.com/cdn";

/** Every text has its own number, as in the game's files. */
const texts = [""];
const text = (value: string) => texts.push(value) - 1;

type Group = { readonly code: number; readonly name: string; readonly members: Members };
/** The name of each member with the number of their row, in the order of the group. */
type Members = Readonly<Record<string, number>>;

/** Groups with an artist in several of them, and one with two themes. */
export const GROUPS: ReadonlyArray<Group> = [
  ...["[+ +]", "[x x]", "[#]", "[12:00]", "[&]", "[Flip That]"].map((name, index) => ({
    code: (index + 1) * 1000 + 1,
    name,
    members: { HeeJin: index * 10 + 1, Yves: index * 10 + 2, "Go Won": index * 10 + 3 },
  })),
  { code: 23001, name: "yyxy", members: { Yves: 23001, Chuu: 23002, "Go Won": 23003 } },
  {
    code: 24001,
    name: "ARTMS",
    members: { HeeJin: 24001, Choerry: 24002, HaSeul: 24003, "Kim Lip": 24004, JinSoul: 24005 },
  },
];
/** Its event has ended, so no card belongs to it any more. */
const EVENT_GROUP: Group = { code: 9001, name: "Event", members: { Nobody: 9001 } };

export const BLUE_BLOOD = 24001;
export const HEAT = 1002;

const themeRow = (code: number, name: string, themeTypeCode = 0) => ({
  code,
  localeName: text(name),
  themeTypeCode,
  themePercentage: 20,
  nameImageSmall: `${CDN}/name_s_${code}.png`,
  nameImageLarge: `${CDN}/name_l_${code}.png`,
});

/** One card of a theme for each member of the group. */
const cardRows = (theme: number, { code: groupID, members }: Group, sellStartAt = 0) =>
  Object.values(members).map((artistID, index) => ({
    code: theme * 100 + index,
    theme,
    groupID,
    artistID,
    type: 0,
    percentage: 1,
    intensifyPercentage: 0,
    cardImageSmall: `${CDN}/card%20s_${theme}_${artistID}.png`,
    cardImageLarge: `${CDN}/card%20l_${theme}_${artistID}.png`,
    sellStartAt: sellStartAt === 0 ? null : sellStartAt,
  }));

const [plusPlus, , , , , , , artms] = GROUPS;
export const RELEASED = Date.UTC(2020, 5, 1);

/** What the toolkit makes of the game's files, with only as much in it as the tests need. */
export const TABLES = {
  grd: [...GROUPS, EVENT_GROUP].map(({ code, name }) => ({
    code,
    localeName: text(name),
    emblemImage: `${CDN}/emblem_${code}.png`,
    bestCardbookImage: `${CDN}/cover_${code}.png`,
  })),
  atd: [...GROUPS, EVENT_GROUP].flatMap(({ code: group, members }) =>
    Object.entries(members).map(([name, code], orderIndex) => ({
      code,
      group,
      orderIndex,
      position: null,
      localeName: text(`${name} `),
      birthday: text("2000-10-19"),
      debut: text("2016-10-05"),
      debutAlbum: text(name),
      nameImage: `${CDN}/lettering_${code}.png`,
      profileImage: `${CDN}/portrait_${code}.png`,
      emptyImageSmall: `${CDN}/empty_s_${code}.png`,
      emptyImageLarge: `${CDN}/empty_l_${code}.png`,
    })),
  ),
  ttd: [0, 5].map((code) => ({
    code,
    ...Object.fromEntries(
      ["C", "B", "A", "S", "R"].map((grade) => [`grade${grade}`, `${CDN}/${grade}_${code}.png`]),
    ),
  })),
  tmd: [
    ...GROUPS.filter((group) => group !== artms).map(({ code, name }) => themeRow(code, name)),
    themeRow(HEAT, "HEAT", 5),
    themeRow(BLUE_BLOOD, "Blue Blood"),
    themeRow(24002, "Virtual Angel"),
  ],
  cdd: [
    ...GROUPS.filter((group) => group !== artms).flatMap((group) => cardRows(group.code, group)),
    ...(plusPlus ? cardRows(HEAT, plusPlus, RELEASED) : []),
    ...(artms ? [...cardRows(BLUE_BLOOD, artms), ...cardRows(24002, artms)] : []),
    // A power-up card, which belongs to no group
    {
      ...cardRows(30001, { code: 0, name: "", members: { power: 0 } })[0],
      percentage: 0,
      intensifyPercentage: 100,
    },
  ],
  msd: GROUPS.flatMap(({ code, name }) => [
    { code, name },
    ...(code === 24001 ? [{ code: 24002, name: "Virtual Angel" }] : []),
  ]).map(({ code, name }) => ({
    code,
    localeName: text(name),
    groupData: code === 24002 ? 24001 : code,
    image: `${CDN}/background_${code}.png`,
    easyPatternCount: 100,
    normalPatternCount: 200,
    hardPatternCount: 300,
    twoStarMaxMiss: 5,
    threeStarMaxMiss: 0,
  })),
  // Two events, and the first collecting one, which is not in the list of events
  emt: [
    {
      code: 16,
      eventType: 1,
      eventCode: 2,
      eventNameLocale: text("Candle Collecting"),
      helpDescLocale: text("Event Period : Dec 15 (Thu) ~ Jan 5 (Thu) 2 PM KST"),
      eventImageMain: `${CDN}/header_candle.png?v=1`,
      eventImageTail: null,
      eventImageTailbg: null,
    },
    {
      code: 3,
      eventType: 2,
      eventCode: 3,
      eventNameLocale: text("HEAT Mission Event"),
      helpDescLocale: text(
        "Event Period : June 1 (Thu) ~ June 8 (Thu) 2 PM KST\n\n※ Good luck.\n※ '[+ +] (EVENT)' group disappears.",
      ),
      eventImageMain: `${CDN}/header_heat.png?v=1`,
      eventImageTail: `${CDN}/footer_heat.png?v=1`,
      eventImageTailbg: `${CDN}/backdrop_heat.png?v=1`,
    },
    {
      code: 17,
      eventType: 3,
      eventCode: 1,
      eventNameLocale: text("Christmas Star Pass"),
      helpDescLocale: text(
        "Event Period : Dec 15 (Thu) ~ Jan 5 (Thu) 2 PM KST\n\n※ Good luck.\n※ Limited Themes updated before December 2022 are obtainable.",
      ),
      eventImageMain: `${CDN}/header_christmas.png?v=1`,
      eventImageTail: null,
      eventImageTailbg: null,
    },
  ],
  // A star pass with two levels, a mission for Mondays and one for its first week
  sps: [{ code: 1, passMaxTier: 2, tierPrice: 100 }],
  fpr: [
    { code: 60, passTier: 1, passExperience: 30, icon: 1501, quantity: 1000 },
    { code: 61, passTier: 2, passExperience: 50, icon: null, quantity: null },
  ].map(({ icon, quantity, ...level }) => ({
    ...level,
    starPassID: 1,
    freePassItemIcon: icon,
    freePassRewardQuantity: quantity,
  })),
  ppr: [
    { code: 60, passTier: 1, premiumPassItemIcon: 1500, previewImage: null },
    {
      code: 61,
      passTier: 2,
      premiumPassItemIcon: 1688,
      previewImage: `${CDN}/best_christmas.png?v=1`,
    },
  ].map((level) => ({ ...level, starPassID: 1, premiumPassQuantity: 1 })),
  pms: [
    { code: 63, weeklyMissionType: 0, dailyMissionType: 1, rewardQuantity: 30 },
    { code: 98, weeklyMissionType: 1, dailyMissionType: null, rewardQuantity: 100 },
  ].map((mission) => ({
    ...mission,
    starPassID: 1,
    orderIndex: 1,
    titleLocale: text("Song Clear"),
    descLocale: text("Clear [+ +] song 5 times with 3 stars (any mode)"),
    conditionCode: 200,
    value: 5,
    uri: "ss://selectmusic",
  })),
  mdd: [
    { code: 200, type: 5001, conditionScript: '{"group":1001,"miss":0}' },
    {
      code: 201,
      type: 5002,
      conditionScript: '{"theme":1002,"artist":1,"grade":2,"cardtype":0,"upgradeout":0}',
    },
    { code: 202, type: 5004, conditionScript: null },
  ],
  emd: [
    {
      titleLocale: text("Song Clear"),
      descLocale: text("Clear [+ +] song 5 times with 3 stars (any mode)"),
      tabTitleLocale: text("Mission 1"),
      missionDescLocale: text("Play [+ +]! (except event group)"),
      backgroundImage: `${CDN}/heat_1.png?v=1`,
      conditionCode: 200,
      value: 5,
      item: 4,
      rewardQuantity: 2500,
      uri: "ss://selectmusic?group=1001",
    },
    {
      titleLocale: text("Obtain Card"),
      descLocale: text("Obtain HeeJin card 1 time (A Grade or above / upgrade included)"),
      conditionCode: 201,
      value: 1,
      item: 11,
      rewardQuantity: 1,
      uri: "ss://store?menu=108",
    },
    {
      titleLocale: text("Mission All Clear"),
      descLocale: text("Clear all 2 missions above"),
      conditionCode: 202,
      value: 2,
      item: 2,
      rewardQuantity: 50,
      uri: null,
    },
    {
      titleLocale: 0,
      descLocale: 0,
      groupCode: 2,
      tabTitleLocale: text("Event Reward"),
      conditionCode: 0,
      value: 0,
      item: 0,
      rewardQuantity: 0,
      uri: null,
    },
  ].map((mission, index) => ({
    code: 50 + index,
    eventCode: 3,
    groupCode: 1,
    orderIndex: index + 1,
    tabTitleLocale: null,
    missionDescLocale: null,
    backgroundImage: null,
    ...mission,
  })),
  cet: [0, 2].map((code) => ({
    code,
    TitleLocale: text("<color=#FFFFFFFF>\nCandle Collecting</color>"),
    itemLocale: text("Candle"),
    eventDescLocale: text("Collect candles"),
    eventItemImage: `${CDN}/candle.png?v=1`,
    eventBgImage: `${CDN}/bg_candle.png?v=1`,
    openItemValue1: 70,
    openItemValue2: 300,
    openItemValue3: 50,
    openItemCooltime2: 8,
    openItemMaxcount: 5,
  })),
  // A wallpaper for everyone and one of an event, in the list of pictures and in the one of the shop
  lbg: [1001, 1012].map((code) => ({
    code,
    groupID: 1001,
    bgImageSmall: `${CDN}/bg_s_${code}.png?v=1`,
    bgImageLarge: `${CDN}/bg_l_${code}.png?v=1`,
  })),
  lbs: [
    { code: 1001, sellType: 3, analyticsData: "[Free] HeeJin Wallpaper" },
    { code: 1012, sellType: 2, analyticsData: "[Event] &] 'Be Honest' Wallpapaer" },
  ].map((row) => ({ ...row, lobbyBgID: row.code })),
  // A picture for everyone, and a set of two
  prd: [
    { code: 1001, eventType: 0, artistID: 1 },
    { code: 1012, eventType: 25_005, artistID: 1 },
    { code: 1013, eventType: 25_005, artistID: 2 },
  ].map((row) => ({ ...row, groupID: 1001, profileImage: `${CDN}/face_${row.code}.png?v=1` })),
  cpy: [{ code: 25_005, name: `${text("HEAT Profile Package Offer")}` }],
  atp: [
    {
      code: 7,
      artist: 1,
      voiceUse: true,
      signatureUse: true,
      UIReadyBT: `${CDN}/ready.png?v=1`,
      UIStartBT: `${CDN}/start.png?v=1`,
      UIMusicSeletBT: `${CDN}/select.png?v=1`,
      voicePreview: [`${CDN}/hello.ogg?v=1`],
      voiceTierUp: null,
    },
  ],
  ats: [21, 22, 23].map((code) => ({
    code,
    artistPackID: 7,
    price: 500,
    productName: 1,
    productImage: `${CDN}/pack.png?v=1`,
    descriptionImage: `${CDN}/pack_details.png?v=1`,
  })),
  // A calendar of an event with two days, the one for new players, and play time, which is no calendar
  amt: [
    {
      code: 1,
      attendanceType: 0,
      attendanceGroup: 1,
      attendanceTitleLocale: text("Special Attendance Gift!"),
      attendanceDescripLocale: text(
        "Attend everyday!\nEvent Period Oct 14 (Fri) ~ Oct 27 (Thu) KST",
      ),
      description: text(
        "Special Attendance Gift!\n\n※ This event is active for 14 days from the starting day.\n※ Good luck.\n※ You should enter this attendance page to activate the available rewards.",
      ),
    },
    { code: 2, attendanceType: 3, attendanceGroup: null },
    { code: 3, attendanceType: 1, attendanceGroup: 2 },
  ].map((row) => ({
    attendanceTitleLocale: 0,
    attendanceDescripLocale: 0,
    description: 0,
    ...row,
  })),
  eat: [
    { code: 1, attendanceGroup: 1, days: 2, rewardIcon1: 1500, rewardQuantity1: 50 },
    { code: 0, attendanceGroup: 1, days: 1, rewardIcon1: 1501, rewardQuantity1: 2000 },
    { code: 10, attendanceGroup: 2, days: 1, rewardIcon1: 1506, rewardQuantity1: 1 },
  ].map((day) => ({ ...day, rewardIcon2: null })),
  // Last, because the rows above add their texts to it
  lcd: texts.map((enUS, code) => ({ code, enUS, koKR: null })),
} satisfies Record<string, ReadonlyArray<JsonObject>>;

/** The names under which the toolkit saves the tables that the rules of the game use. */
export const RULES = {
  song_lengths: "songLengths",
  cbd: "cardStats",
  cds: "cardPacks",
  csd: "sellPrices",
  ces: "inventoryExpansions",
  cac: "achievements",
  cid: "upgradeOdds",
  attendance: "attendance",
  acd: "attendanceBonuses",
  play_time: "playTime",
  lwi: "leagueClasses",
  lwr: "leagueRewards",
  mrc: "monthlyRewards",
  wrc: "seasons",
  hps: "headphoneProducts",
  rps: "rhythmPointProducts",
  dcs: "specialProducts",
  icd: "nicknameCharacters",
  wfd: "blockedWords",
} as const;

/** The folder with the game's files, which every test can change for itself. */
export class GameFiles extends Context.Service<
  GameFiles,
  { readonly write: (path: string, content: Json) => Effect.Effect<void> }
>()("@sslo/server/test/GameFiles") {
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const contentRoot = yield* files.makeTempDirectoryScoped();
      yield* files.makeDirectory(`${contentRoot}/work/catalog`, { recursive: true });
      yield* files.makeDirectory(`${contentRoot}/work/cdn`);
      const write = (path: string, content: Json) =>
        Effect.orDie(
          files.writeFileString(`${contentRoot}/work/${path}.json`, JSON.stringify(content)),
        );

      for (const [name, rows] of Object.entries(TABLES)) yield* write(`catalog/${name}`, rows);
      const rules = yield* Effect.provide(Catalog, CatalogTest);
      for (const [name, key] of Object.entries(RULES))
        yield* write(`catalog/${name}`, [...rules[key].values()]);
      yield* write("cdn/context", {
        version: 7,
        context: { MusicData: { file: `${CDN}/tables/msd.json.gz`, version: 1 } },
      });
      yield* write("cdn/index", { "/a picture.png": "work/cdn/files/1" });

      const config = yield* AppConfig;
      return Layer.mergeAll(
        Layer.succeed(GameFiles, { write }),
        Layer.succeed(AppConfig, { ...config, contentRoot }),
      );
    }),
  ).pipe(Layer.provide(ConfigTest));
}
