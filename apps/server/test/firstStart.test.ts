import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import type { GameCatalog } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { artists, contentRevisions, groups } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { eq } from "drizzle-orm";
import { Context, Effect, FileSystem, Layer } from "effect";
import { AppConfig } from "../src/AppConfig.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import { seedCatalog } from "../src/catalog/seedCatalog.ts";
import { Content } from "../src/http/Content.ts";
import type { Json, JsonObject } from "../src/json.ts";
import { CatalogTest } from "./CatalogTest.ts";
import { ConfigTest } from "./TestApp.ts";

const CDN = "http://cdn.example.com/cdn";

/** Every text has its own number, as in the game's files. */
const texts = [""];
const text = (value: string) => texts.push(value) - 1;

type Group = { readonly code: number; readonly name: string; readonly members: Members };
/** The name of each member with the number of their row, in the order of the group. */
type Members = Readonly<Record<string, number>>;

/** The groups that left Chuu out, the one of yyxy, and ARTMS with the names that the fan build mixed up. */
const GROUPS: ReadonlyArray<Group> = [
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

const VIRTUAL_ANGEL = 24002;
const BLUE_BLOOD = 24001;
const HEAT = 1002;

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
const RELEASED = Date.UTC(2020, 5, 1);

/** What the toolkit makes of the game's files, with only as much in it as the tests need. */
const TABLES = {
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
    themeRow(VIRTUAL_ANGEL, "Virtual Angel"),
  ],
  cdd: [
    ...GROUPS.filter((group) => group !== artms).flatMap((group) => cardRows(group.code, group)),
    ...(plusPlus ? cardRows(HEAT, plusPlus, RELEASED) : []),
    ...(artms ? [...cardRows(BLUE_BLOOD, artms), ...cardRows(VIRTUAL_ANGEL, artms)] : []),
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
  // Last, because the rows above add their texts to it
  lcd: texts.map((enUS, code) => ({ code, enUS })),
} satisfies Record<string, ReadonlyArray<JsonObject>>;

/** The names under which the toolkit saves the tables that the rules of the game use. */
const RULES = {
  song_lengths: "songLengths",
  cbd: "cardStats",
  cds: "cardPacks",
  csd: "sellPrices",
  ces: "inventoryExpansions",
  cac: "achievements",
  cid: "upgradeOdds",
  mss: "missions",
  attendance: "attendance",
  acd: "attendanceBonuses",
  play_time: "playTime",
  lwi: "leagueClasses",
  lwr: "leagueRewards",
  hps: "headphoneProducts",
  rps: "rhythmPointProducts",
  dcs: "specialProducts",
  ats: "artistPacks",
  prd: "profilePictures",
  icd: "nicknameCharacters",
  wfd: "blockedWords",
} as const;

/** The folder with the game's files, which every test can change for itself. */
class GameFiles extends Context.Service<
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

const FirstStart = Layer.effectDiscard(Database.migrate).pipe(
  Layer.provideMerge(GameFiles.layer),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

const membersOf = ({ groups: all, artists: people }: GameCatalog, name: string) =>
  all
    .find((group) => group.name === name)
    ?.members.map(({ artist }) => people.find(({ code }) => code === artist)?.name);

const firstRevision = Effect.gen(function* () {
  const { db } = yield* Database;
  const [first, ...more] = yield* db.select().from(contentRevisions);
  assert.deepStrictEqual(more, []);
  return first ?? (yield* Effect.die("nothing was published"));
});

layer(FirstStart)("The first start", (it) => {
  it.effect("copies nothing at all if a file is broken", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const { write } = yield* GameFiles;
      const [first, ...others] = TABLES.cdd;
      yield* write("catalog/cdd", [{ ...first, artistID: 123 }, ...others]);
      yield* Effect.exit(seedCatalog);
      assert.strictEqual(yield* db.$count(artists), 0);
      yield* write("catalog/cdd", TABLES.cdd);
    }),
  );

  it.effect("publishes the original game as it was", () =>
    Effect.gen(function* () {
      yield* seedCatalog;
      const { content, catalog, publishedAt } = yield* firstRevision;
      assert.deepStrictEqual(content, ORIGINAL_CONTENT);
      assert.strictEqual(publishedAt.getTime(), 0);
      assert.deepStrictEqual(
        catalog.groups.map(({ code, name }) => [code, name]),
        GROUPS.map(({ code, name }) => [code, name]),
      );
      assert.deepStrictEqual(membersOf(catalog, "[+ +]"), ["HeeJin", "Yves", "Go Won"]);
      assert.deepStrictEqual(catalog.artists.map(({ name }) => name).toSorted(), [
        "Choerry",
        "Chuu",
        "Go Won",
        "HaSeul",
        "HeeJin",
        "JinSoul",
        "Kim Lip",
        "Yves",
      ]);
      assert.strictEqual(catalog.songs.length, GROUPS.length + 1);

      const release = catalog.releases.find(({ id }) => id === HEAT);
      assert.deepInclude(release, {
        isLimited: true,
        tenOffer: 95,
        oneOffer: 96,
        releasedAt: RELEASED,
      });
      const [theme] = release?.themes ?? [];
      assert.deepInclude(theme, { name: "HEAT", group: 1001, edges: 5 });
      assert.deepStrictEqual(theme?.cards[0], {
        code: 100_200,
        member: 1,
        isPrism: false,
        small: "/card s_1002_1.png",
        large: "/card l_1002_1.png",
      });
      assert.strictEqual(catalog.edges.find(({ code }) => code === 5)?.name, "HEAT");
      const cards = catalog.releases.flatMap(({ themes }) => themes.flatMap((one) => one.cards));
      assert.strictEqual(cards.length, TABLES.cdd.length - 1);
    }),
  );

  it.effect("corrects the mistakes of the fan build in the first draft", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      const names = catalog.groups.map(({ name }) => name);
      assert.includeMembers(names, ["beauty&thebeat", "DALL", "Hyper-Ego"]);
      assert.notInclude(names, "ARTMS");
      assert.deepStrictEqual(membersOf(catalog, "DALL"), [
        "HeeJin",
        "HaSeul",
        "Kim Lip",
        "JinSoul",
        "Choerry",
      ]);
      assert.deepStrictEqual(membersOf(catalog, "Hyper-Ego"), [
        "HeeJin",
        "Kim Lip",
        "JinSoul",
        "Choerry",
      ]);

      const album = catalog.groups.find(({ name }) => name === "Hyper-Ego");
      const themes = catalog.releases.flatMap((release) => release.themes);
      const blueBlood = themes.find(({ code }) => code === BLUE_BLOOD);
      assert.strictEqual(blueBlood?.group, album?.code);
      assert.sameMembers(
        blueBlood?.cards.map((card) => card.member) ?? [],
        album?.members.map(({ code }) => code) ?? [],
      );
      assert.strictEqual(catalog.songs.find(({ code }) => code === 24001)?.group, album?.code);
      assert.strictEqual(catalog.songs.find(({ code }) => code === 24002)?.group, 24001);
      assert.strictEqual(themes.find(({ code }) => code === VIRTUAL_ANGEL)?.cards.length, 5);
    }),
  );

  it.effect("gives Chuu her place after Yves on the albums that left her out", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      for (const name of ["[+ +]", "[x x]", "[#]", "[12:00]", "[&]", "[Flip That]"])
        assert.deepStrictEqual(membersOf(catalog, name), ["HeeJin", "Yves", "Chuu", "Go Won"]);
      assert.deepInclude(
        catalog.artists.find(({ name }) => name === "Chuu"),
        { birthday: "1999-10-20", debutedOn: "2017-12-28", debutAlbum: "Chuu" },
      );
    }),
  );

  it.effect("happens only once, so it never undoes what the admin panel changed", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      yield* db.update(groups).set({ name: "Renamed" }).where(eq(groups.code, 1001));
      const before = yield* readCatalog();
      yield* seedCatalog;
      assert.deepStrictEqual(yield* readCatalog(), before);
      yield* firstRevision;
    }),
  );
});

layer(FirstStart)("The game's files", (it) => {
  it.effect("are read as they are", () =>
    Effect.gen(function* () {
      const loaded = yield* Effect.provide(Catalog, Catalog.layer);
      const expected = yield* Effect.provide(Catalog, CatalogTest);
      for (const key of Object.values(RULES)) assert.deepStrictEqual(loaded[key], expected[key]);
      assert.strictEqual(loaded.cards.size, TABLES.cdd.length);

      const content = yield* Effect.provide(Content, Content.layer);
      assert.strictEqual(content.assetContext.version, 7);
      assert.isTrue(content.find("/a picture.png")?.endsWith("/work/cdn/files/1"));
      assert.isUndefined(content.find("/../secret"));
    }),
  );

  it.effect("stop the server from starting if one is broken", () =>
    Effect.gen(function* () {
      const { write } = yield* GameFiles;
      yield* write("catalog/hps", [{ code: 1, price: "free" }]);
      const error = yield* Effect.flip(Effect.provide(Catalog, Catalog.layer));
      assert.strictEqual(error._tag, "SchemaError");
    }),
  );
});
