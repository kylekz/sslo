import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import { type GameCatalog, themesIn } from "@sslo/content/catalog";
import {
  type GameContent,
  ORIGINAL_CONTENT,
  type ProductTerms,
  withTerms,
} from "@sslo/content/GameContent";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import { packOffers } from "@sslo/content/offers";
import type { CalendarPrize } from "@sslo/content/prizes";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { type Bundle, NO_CLIPS } from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { cards, mail } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { eq } from "drizzle-orm";
import { Effect, FileSystem, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { AppConfig } from "../src/AppConfig.ts";
import { GRADE } from "../src/cards/grades.ts";
import { Catalog } from "../src/catalog/Catalog.ts";
import { LiveContent } from "../src/content/LiveContent.ts";
import { LiveTables } from "../src/content/LiveTables.ts";
import { calendarLook } from "../src/content/rewardLooks.ts";
import type { Columns, Table } from "../src/content/tables.ts";
import { GameCode } from "../src/game/GameError.ts";
import { Content } from "../src/http/Content.ts";
import { CatalogTest } from "./CatalogTest.ts";
import { LoadedDice } from "./LoadedDice.ts";
import {
  CANDLES,
  GODDESS,
  member,
  ORIGINAL_CATALOG,
  PLAY_CALENDAR,
  PLAY_MISSIONS,
  PLAY_PASS,
  publish,
  publishOriginal,
  wallpaper,
} from "./originalCatalog.ts";
import {
  codeOf,
  ConfigTest,
  GAME_KEY,
  getPlayer,
  newPlayer,
  playSong,
  resultOf,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

/** Midnight in Korea at the start of Monday. The clock of a test starts four days earlier. */
const MONDAY = Date.UTC(1970, 0, 4, 15);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const RELEASE = 7002;

/** HeeJin's two themes of the original game, for a week from Monday. */
const WITH_THEME: GameContent = {
  ...ORIGINAL_CONTENT,
  themes: [{ id: 3, release: RELEASE, startsOn: "1970-01-05", endsOn: "1970-01-12" }],
  lastThemeId: 3,
};
const [TEN, ONE] = packOffers(WITH_THEME).map(({ code }) => code);

const LimitedPack = Schema.Tuple([
  Schema.Struct({
    item: Schema.Int,
    quantity: Schema.Int,
    context: Schema.Array(
      Schema.Struct({ cardID: Schema.Int, grade: Schema.Int, isPrism: Schema.Boolean }),
    ),
  }),
]);

layer(TestApp)("Limited packs", (it) => {
  it.effect("are only sold while their theme is on", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MONDAY - HOUR);
      yield* publish(WITH_THEME);
      const player = yield* newPlayer("HeeJin");
      const buy = codeOf(player.call("Store.buyRecommendItem", TEN, 0));
      assert.strictEqual(yield* buy, GameCode.ProductUnavailable);

      yield* TestClock.setTime(MONDAY);
      const [pack] = yield* resultOf(player.call("Store.buyRecommendItem", TEN, 0), LimitedPack);
      assert.deepInclude(pack, { item: 1, quantity: 10 });
      assert.isTrue(pack.context.some(({ cardID }) => cardID > 7000 && cardID < 8000));
      assert.isTrue(pack.context.some(({ grade }) => grade >= GRADE.S));
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 150);

      yield* TestClock.setTime(MONDAY + 7 * DAY);
      assert.strictEqual(yield* buy, GameCode.ProductUnavailable);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 150);
    }),
  );

  it.effect("limits single cards to ten a day, until midnight in Korea", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MONDAY + 23 * HOUR);
      const player = yield* newPlayer("HyunJin");
      yield* setPlayer(player.id, { diamonds: 1000 });
      const buy = codeOf(player.call("Store.buyRecommendItem", ONE, 0));
      const codes = yield* Effect.all(
        Array.from({ length: 12 }, () => buy),
        { concurrency: "unbounded" },
      );
      assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 10);
      assert.strictEqual(codes.filter((code) => code === GameCode.SoldOut).length, 2);
      const { result } = yield* player.call("Store.getBuyCount");
      assert.deepInclude(result, {
        cardpackStoreCode: -1,
        hpStoreCode: -1,
        diamondStoreCode: -1,
        rpStoreCode: -1,
        specialStoreCode: -1,
        recommendStoreCode: ONE,
        buyCnt: 10,
      });
      yield* TestClock.adjust("1 hour");
      assert.strictEqual(yield* buy, GameCode.Ok);
    }),
  );

  it.effect("wait in the mailbox if they do not fit", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const player = yield* newPlayer("GoWon");
      const owned = db.$count(cards, eq(cards.playerId, player.id));
      const before = yield* owned;
      // Nine free places
      yield* setPlayer(player.id, { cardSlotsBought: before + 9 - 200 });
      const { result, invoke } = yield* player.call("Store.buyRecommendItem", TEN, 0);
      assert.deepStrictEqual(result, []);
      assert.includeMembers(
        invoke.map(({ method }) => method),
        ["exceedMaxCardInventory", "sendCardPackInPostBox", "updateMissionProgress"],
      );
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 150);
      assert.strictEqual(yield* owned, before);

      yield* setPlayer(player.id, { cardSlotsBought: 0 });
      const [pack] = yield* resultOf(player.call("PostBox.takeAttachmentAll"), LimitedPack);
      assert.deepInclude(pack, { item: 1, quantity: 10 });
      assert.isTrue(pack.context.some(({ cardID }) => cardID > 7000 && cardID < 8000));
      assert.strictEqual(yield* owned, before + 10);
    }),
  );

  it.effect("follows the chance that was published", () =>
    Effect.gen(function* () {
      yield* publish({
        ...WITH_THEME,
        featuredPacks: { ...WITH_THEME.featuredPacks, themePercent: 100 },
      });
      const player = yield* newPlayer("HaSeul");
      yield* player.call("Store.buyRecommendItem", TEN, 0);
      const { db } = yield* Database;
      const owned = yield* db.select().from(cards).where(eq(cards.playerId, player.id));
      assert.strictEqual(owned.filter(({ cardCode }) => cardCode > 7000).length, 10);
    }),
  );

  it.effect("hold one limited card in ten without any luck, and only limited ones with a lot", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MONDAY);
      yield* publish(WITH_THEME);
      const player = yield* newPlayer("ViVi");
      const limitedCards = Effect.fnUntraced(function* (share: number) {
        yield* LoadedDice.always(share);
        const [{ context }] = yield* resultOf(
          player.call("Store.buyRecommendItem", TEN, 0),
          Schema.Tuple([
            Schema.Struct({ context: Schema.Array(Schema.Struct({ cardID: Schema.Int })) }),
          ]),
        );
        return context.map(({ cardID }) => cardID).filter((code) => code > 7000);
      });
      assert.deepStrictEqual(yield* limitedCards(0.9999), [7301]);
      yield* LoadedDice.next();
      assert.strictEqual((yield* limitedCards(0)).length, 10);
    }).pipe(Effect.ensuring(LoadedDice.next())),
  );
});

layer(TestApp)("Published prices", (it) => {
  const HEADPHONES = { kind: "headphones", code: 3 } as const;
  const original: ProductTerms = { price: 30, isOnSale: true };
  const priced = (terms: ProductTerms) => withTerms(ORIGINAL_CONTENT, HEADPHONES, terms, original);

  it.effect("wait until the player has logged in again", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      yield* TestClock.adjust("1 minute");
      yield* publish(priced({ price: 20, isOnSale: true }));
      const buy = (call: typeof player.call) => codeOf(call("Store.buyHeadphone", 3));
      assert.strictEqual(yield* buy(player.call), GameCode.ProductUnavailable);
      // Something that did not change can still be bought
      assert.strictEqual(yield* codeOf(player.call("Store.buyRhythmPoint", 0)), GameCode.Ok);

      yield* TestClock.adjust("1 minute");
      const again = yield* player.relogin;
      assert.strictEqual(yield* buy(again.call), GameCode.Ok);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 300 - 10 - 20);
    }),
  );

  it.effect("can take a product off the shelf", () =>
    Effect.gen(function* () {
      yield* publish(priced({ price: 30, isOnSale: false }));
      const player = yield* newPlayer("ViVi");
      assert.strictEqual(
        yield* codeOf(player.call("Store.buyHeadphone", 3)),
        GameCode.ProductUnavailable,
      );
    }),
  );
});

layer(TestApp)("Song rewards", (it) => {
  /** The diamonds that wait in the mailbox, all in one message. */
  const waiting = (player: TestPlayer) =>
    Effect.map(
      resultOf(
        player.call("PostBox.getMessageList"),
        Schema.Array(Schema.Struct({ objectID: Schema.Int, quantity: Schema.Int })),
      ),
      (messages) => {
        assert.isAtMost(messages.length, 1);
        return messages[0] ?? { objectID: 0, quantity: 0 };
      },
    );

  it.effect("pay for the first songs of a day, and once for three stars", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MONDAY + HOUR);
      const player = yield* newPlayer("KimLip");
      yield* setPlayer(player.id, { headphones: 100 });
      const play = Effect.andThen(playSong(player), waiting(player));
      assert.strictEqual((yield* play).quantity, 0);

      yield* publish({
        ...ORIGINAL_CONTENT,
        songRewards: { diamonds: 5, songsPerDay: 3, threeStarBonus: 10 },
      });
      // The song from before counts, and it already had three stars
      assert.strictEqual((yield* play).quantity, 5);
      assert.strictEqual((yield* play).quantity, 10);
      const { objectID, quantity } = yield* play;
      assert.strictEqual(quantity, 10);

      yield* player.call("PostBox.takeAttachment", objectID);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 310);
      yield* TestClock.setTime(MONDAY + DAY);
      assert.strictEqual((yield* play).quantity, 5);

      const other = yield* newPlayer("JinSoul");
      yield* playSong(other);
      assert.strictEqual((yield* waiting(other)).quantity, 15);
    }),
  );
});

/** The original game with a twelfth member in [+ +], who has a regular card. */
const [ORIGINAL_GROUP] = ORIGINAL_CATALOG.groups;
const CHUU_CARD = {
  code: 50_001,
  member: 50_001,
  isPrism: false,
  small: "/custom/s.png",
  large: "/custom/l.png",
};
const WITH_CHUU: GameCatalog = {
  ...ORIGINAL_CATALOG,
  artists: [
    ...ORIGINAL_CATALOG.artists,
    { code: 12, name: "Chuu", birthday: "1999-10-20", debutedOn: "2017-12-28", debutAlbum: null },
  ],
  groups: ORIGINAL_CATALOG.groups.map((group) => ({
    ...group,
    members: [...group.members.slice(0, 9), member(50_001, 12), ...group.members.slice(9)],
  })),
  releases: ORIGINAL_CATALOG.releases.map((release) =>
    release.id !== 1001
      ? release
      : {
          ...release,
          themes: release.themes.map((theme) => ({ ...theme, cards: [...theme.cards, CHUU_CARD] })),
        },
  ),
};

layer(TestApp)("New members", (it) => {
  const deckSize = Effect.fnUntraced(function* (playerId: number) {
    const { db } = yield* Database;
    return yield* db.$count(cards, eq(cards.playerId, playerId));
  });

  it.effect("get into the first deck of new players, and into packs", () =>
    Effect.gen(function* () {
      const before = yield* newPlayer("GoWon");
      assert.strictEqual(yield* deckSize(before.id), 11);
      yield* publish(ORIGINAL_CONTENT, WITH_CHUU);
      const after = yield* newPlayer("Yves");
      assert.strictEqual(yield* deckSize(after.id), 12);
      assert.deepInclude((yield* Catalog).cards.get(50_001), {
        groupID: 1001,
        artistID: 50_001,
        percentage: 1,
      });
    }),
  );

  it.effect("are not in packs of players whose game does not know them yet", () =>
    Effect.gen(function* () {
      yield* publish(ORIGINAL_CONTENT);
      yield* TestClock.adjust("1 minute");
      const player = yield* newPlayer("ViVi");
      yield* TestClock.adjust("1 minute");
      // Half of the normal cards in packs are the new one, so a pack of 30 would have it
      yield* publish(ORIGINAL_CONTENT, {
        ...WITH_CHUU,
        releases: WITH_CHUU.releases
          .filter(({ id }) => id === 1001)
          .map((release) => ({
            ...release,
            themes: release.themes.map((theme) => ({
              ...theme,
              cards: theme.cards.filter(
                ({ code, isPrism }) => isPrism || code === 1001 || code > 50_000,
              ),
            })),
          })),
      });
      const { db } = yield* Database;
      const drawsChuu = Effect.fnUntraced(function* (call: typeof player.call) {
        yield* setPlayer(player.id, { diamonds: 240 });
        yield* db.delete(cards).where(eq(cards.playerId, player.id));
        assert.strictEqual(yield* codeOf(call("Store.buyCardPack", 0)), GameCode.Ok);
        const owned = yield* db.select().from(cards).where(eq(cards.playerId, player.id));
        return owned.some(({ cardCode }) => cardCode === CHUU_CARD.code);
      });
      assert.isFalse(yield* drawsChuu(player.call));
      yield* TestClock.adjust("1 minute");
      assert.isTrue(yield* drawsChuu((yield* player.relogin).call));
    }),
  );

  it.effect("wait in the mailbox until the player has downloaded them", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("1 hour");
      const player = yield* newPlayer("Choerry");
      yield* TestClock.adjust("1 hour");
      const revisionId = yield* publish(ORIGINAL_CONTENT, WITH_CHUU);
      const { db } = yield* Database;
      yield* db.insert(mail).values({
        playerId: player.id,
        gift: { kind: "cards", item: 2, cards: [{ cardCode: 50_001, grade: 0, level: 1 }] },
        subject: "Chuu joined",
        description: "Welcome",
        revisionId,
        expiresAt: new Date(DAY),
      });
      const messages = (call: typeof player.call) =>
        resultOf(
          call("PostBox.getMessageList"),
          Schema.Array(Schema.Struct({ objectID: Schema.Int })),
        );
      assert.deepStrictEqual(yield* messages(player.call), []);
      const again = yield* player.relogin;
      const [message] = yield* messages(again.call);
      assert.strictEqual(
        yield* codeOf(again.call("PostBox.takeAttachment", message?.objectID)),
        GameCode.Ok,
      );
    }),
  );
});

const CDN = "http://game.test/cdn/";

const encode = (rows: ReadonlyArray<Columns>) => {
  const cipher = createCipheriv("aes-256-ecb", GAME_KEY, null);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(rows)), cipher.final()]);
  return Bun.gzipSync(Buffer.from(encrypted.toString("base64")));
};

const Rows = Schema.fromJsonString(Schema.Array(Schema.Record(Schema.String, Schema.Json)));

/** Reads a table the way the game does. */
const decode = (file: Uint8Array) => {
  const cipher = createDecipheriv("aes-256-ecb", GAME_KEY, null);
  const text = Buffer.from(Bun.gunzipSync(new Uint8Array(file))).toString();
  const decrypted = Buffer.concat([cipher.update(Buffer.from(text, "base64")), cipher.final()]);
  return Schema.decodeUnknownEffect(Rows)(decrypted.toString());
};

const offer = (code: number, name: string) => ({
  code,
  price: 150,
  productName: 181510212,
  storeMenuID: 108,
  pointReward: 1,
  descriptionType: 2,
  descriptionImage: `${CDN}${name}.png?v=1`,
});

/** The number changes with the picture. */
const urlOf = (path: string) =>
  `http://game.test/cdn${path}?v=${Bun.hash.crc32(path) & 0x7fffffff}`;

/** The two old offers of HeeJin's release, one of which lost its picture, and the ones that show no theme. */
const OFFERS = [offer(1387, "kept"), offer(1388, "lost"), offer(1828, "kept"), offer(1829, "kept")];

/** The original tables, with a few rows and columns of each. */
const TABLES = {
  rcs: OFFERS,
  cds: [],
  hps: [{ code: 3, price: 30, quantity: 60, sellStartAt: null, sellEndAt: null }],
  rps: [],
  dcs: [],
  atd: (ORIGINAL_GROUP?.members ?? []).map(({ code }, index) => ({
    code,
    group: 1001,
    localeName: 10 + index,
    birthday: 30,
    orderIndex: index,
    nameImage: `${CDN}lettering_${code}.png?v=1`,
  })),
  grd: [{ code: 1001, localeName: 1, cardLocaleName: 1, equipableSlot: 11 }],
  ttd: [{ code: 0, gradeC: `${CDN}c.png?v=1` }],
  tmd: themesIn(ORIGINAL_CATALOG).map(({ code }) => ({ code, localeName: 2, themeTypeCode: 0 })),
  cdd: themesIn(ORIGINAL_CATALOG).flatMap((theme) =>
    theme.cards.map(({ code, member: artistID, large }) => ({
      code,
      theme: theme.code,
      groupID: theme.group,
      artistID,
      cardImageLarge: `${CDN}${large.slice(1)}?v=1`,
    })),
  ),
  msd: [
    {
      code: 1,
      groupData: 1001,
      artistCode: "[1]",
      localeDisplayGroupName: 1,
      album: `${CDN}album.png?v=1`,
      albumBgColor: "0x1c3f43FF",
      albumFontColor: "0xFFFFFFFF",
      hardPatternCount: 300,
      secondOrderIndex: 40,
    },
  ],
  emt: [{ code: 16, eventType: 1, eventCode: 2 }],
  cet: [{ code: 2, openItemValue1: 70 }],
  emd: [
    // The original reward for the first tab, with a picture and a name of its own
    { code: 9, value: 5, item: 80_011, rewardQuantity: 1, itemIcon: 1655, itemName: 5 },
    { code: 10, value: 0, item: 0, rewardQuantity: 0, itemIcon: 0, itemName: 0 },
  ],
  sps: [{ code: 4, passMaxTier: 40 }],
  // An original pass, whose premium side was sold for real money until it ended
  spi: [{ code: 12, starPassID: 4, passSku: "premiumpass", sellStartAt: 1, sellEndAt: 2 }],
  fpr: [
    { code: 1, starPassID: 4, passTier: 1, freePassItemIcon: 1501, freePassRewardQuantity: 1_000 },
  ],
  ppr: [
    { code: 1, starPassID: 4, passTier: 1, premiumPassItemIcon: 1500, premiumPassQuantity: 20 },
  ],
  pms: [{ code: 1, starPassID: 4 }],
  smp: [
    { code: 101, tabName: 7 },
    { code: 102, tabName: 8 },
    { code: 103, tabName: 9 },
    { code: 7001, tabName: 10, orderIndex: 1, tabGroup: 7, storeType: 9 },
  ],
  lbg: ORIGINAL_CATALOG.wallpapers.map(({ code }) => ({ code, groupID: 1001, bgName: 11 })),
  lbs: ORIGINAL_CATALOG.wallpapers.map(({ code }) => ({
    code,
    lobbyBgID: code,
    sellType: code === 1012 ? 2 : 3,
    eventManagementID: code === 1012 ? 4 : null,
    bgSku: null,
  })),
  prd: [1001, 1012, 1013].map((code) => ({
    code,
    eventType: code === 1001 ? 0 : 25_005,
    name: null,
  })),
  atp: [
    {
      code: 7,
      artist: 1,
      voiceUse: true,
      signatureUse: true,
      voicePreview: [`${CDN}hello.ogg?v=1`],
      voiceReady: [`${CDN}ready.ogg?v=1`],
    },
  ],
  ats: [21, 22, 23].map((code) => ({
    code,
    artistPackID: 7,
    productName: 12,
    price: 100,
    sellStartAt: null,
    SellEndAt: null,
    sku: null,
  })),
  // An event that is over, and the calendar for new players, which is as well
  amt: [
    { code: 1, attendanceType: 0, attendanceGroup: 1, StartAt: 1, EndAt: 2 },
    {
      code: 3,
      attendanceType: 1,
      attendanceGroup: 2,
      attendanceTitleLocale: 3,
      attendanceDescripLocale: 5,
      description: 5,
      eventPeriod: 14,
      StartAt: 1,
      EndAt: 2,
    },
  ],
  eat: [
    { code: 0, attendanceGroup: 1, days: 1, popupStoreType: false, headerIcon: 1501 },
    { code: 10, attendanceGroup: 2, days: 1, popupStoreType: true, headerIcon: 1506 },
  ],
  cad: [{ code: 0, iconType1: 2, icon1: 209, localeName1: 5, quantity1: 5, sku: null }],
  mss: ORIGINAL_MISSIONS.map(({ code }, orderIndex) => ({ code, orderIndex, conditionCode: 1 })),
  lcd: [
    { code: 1, enUS: "[+ +]", koKR: "[+ +]" },
    { code: 2, enUS: "Clear song 2 times (any mode)", koKR: "곡 클리어 2회 (모드 상관없이)" },
    { code: 3, enUS: "Song Clear", koKR: "곡 클리어" },
    {
      code: 4,
      enUS: "Clear song {0} times. (any difficulty)",
      koKR: "난이도에 상관없이 곡을 {0}회 클리어하세요.",
    },
    { code: 5, enUS: "'Wallpaper'", koKR: "배경" },
    { code: 181_450_033, enUS: "The sale period has ended.", koKR: "종료되었습니다." },
  ],
} satisfies Partial<Record<Table, ReadonlyArray<Columns>>>;

const FilesTest = Layer.effect(
  Content,
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const folder = yield* files.makeTempDirectoryScoped();
    for (const [name, rows] of Object.entries(TABLES)) {
      yield* files.writeFile(`${folder}/${name}`, encode(rows));
    }
    const index = new Map([
      ...Object.keys(TABLES).map(
        (name) => [`/tables/${name}.json.gz`, `${folder}/${name}`] as const,
      ),
      ["/kept_enUS.png", "kept.png"],
      ["/lost_enUS.png", "static/blank.png"],
    ]);
    const table = (name: string) => ({ file: `${CDN}tables/${name}.json.gz`, version: 1 });
    return Content.of({
      assetContext: {
        version: 1,
        context: {
          CdnAddress: { file: CDN, version: 1 },
          RecommendStoreData: table("rcs"),
          HeadphoneStoreData: table("hps"),
          MusicData: table("msd"),
          CardData: table("cdd"),
        },
      },
      silence: "",
      find: (path) => index.get(path),
    });
  }),
);

const TablesTest = LiveTables.layer.pipe(
  Layer.provideMerge(LiveContent.layer),
  Layer.provideMerge(Layer.mergeAll(FilesTest, CatalogTest)),
  Layer.provideMerge(Layer.effectDiscard(Effect.andThen(Database.migrate, publishOriginal))),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer, ConfigTest)),
);

/** Reading a table can change the order of its columns. */
const textOf = (row: Columns) =>
  JSON.stringify(Object.entries(row).toSorted(([one], [other]) => one.localeCompare(other)));

/** The rows of a table that a publication changed or added. */
const changedRows = Effect.fnUntraced(function* (revision: number, table: keyof typeof TABLES) {
  const file = yield* (yield* LiveTables).file(revision, `${table}.json.gz`);
  if (file === undefined) return [];
  const before = new Set(TABLES[table].map(textOf));
  return (yield* decode(file)).filter((row) => !before.has(textOf(row)));
});

layer(TablesTest)("Published tables", (it) => {
  it.effect(
    "only replace what changed, and stay available for an hour after the next publication",
    () =>
      Effect.gen(function* () {
        const tables = yield* LiveTables;
        const { publicUrl } = yield* AppConfig;
        assert.strictEqual((yield* tables.assetContext).version, 1);

        yield* TestClock.setTime(MONDAY);
        const first = yield* publish(WITH_THEME);
        const { version, context } = yield* tables.assetContext;
        assert.notStrictEqual(version, 1);
        assert.strictEqual(
          context.RecommendStoreData?.file,
          `${publicUrl}/cdn/tables/r${first}/rcs.json.gz`,
        );
        assert.strictEqual(context.HeadphoneStoreData?.version, 1);
        assert.strictEqual(context.MusicData?.version, 1);
        assert.strictEqual(context.CardData?.version, 1);

        const [ten, one] = yield* changedRows(first, "rcs");
        assert.deepInclude(ten, {
          code: TEN,
          storeMenuID: 101,
          price: 150,
          buyCount: 0,
          onedaySell: false,
          sellStartAt: MONDAY,
          sellEndAt: MONDAY + 7 * DAY,
          pointReward: null,
          descriptionType: 2,
          descriptionImage: `${CDN}kept.png?v=1`,
        });
        assert.deepInclude(one, {
          code: ONE,
          price: 15,
          buyCount: 10,
          onedaySell: true,
          descriptionType: 1,
          descriptionImage: null,
        });

        yield* TestClock.adjust("1 day");
        const headphones = { kind: "headphones", code: 3 } as const;
        const second = yield* publish(
          withTerms(
            WITH_THEME,
            headphones,
            { price: 5, isOnSale: false },
            { price: 30, isOnSale: true },
          ),
        );
        const [changed] = yield* changedRows(second, "hps");
        assert.deepInclude(changed, { price: 5, quantity: 60, sellStartAt: 4_102_444_800_000 });
        assert.notStrictEqual((yield* tables.assetContext).version, version);
        yield* TestClock.adjust("1 hour");
        assert.isDefined(yield* tables.file(first, "rcs.json.gz"));
        yield* TestClock.adjust("1 second");
        assert.isUndefined(yield* tables.file(first, "rcs.json.gz"));
        assert.isDefined(yield* tables.file(second, "rcs.json.gz"));
        assert.isUndefined(yield* tables.file(second + 1, "rcs.json.gz"));
      }),
  );

  it.effect("give a group one more place, and leave the other members alone", () =>
    Effect.gen(function* () {
      const revision = yield* publish(ORIGINAL_CONTENT, WITH_CHUU);
      const [group] = yield* changedRows(revision, "grd");
      assert.deepInclude(group, { code: 1001, localeName: 1, equipableSlot: 12 });

      const members = yield* changedRows(revision, "atd");
      // The two after Chuu move by one place
      assert.deepStrictEqual(
        members.map(({ code, orderIndex }) => [code, orderIndex]),
        [
          [10, 10],
          [11, 11],
          [50_001, 9],
        ],
      );
      const [goWon, , chuu] = members;
      assert.deepInclude(goWon, { localeName: 19, nameImage: `${CDN}lettering_10.png?v=1` });
      assert.deepInclude(chuu, {
        group: 1001,
        position: null,
        nameImage: urlOf("/lettering_12.png"),
        bonusBirthday: Date.UTC(1999, 9, 19, 15),
      });
      const texts = new Map(
        (yield* changedRows(revision, "lcd")).map((row) => [row.code, row.koKR]),
      );
      assert.strictEqual(texts.get(chuu?.localeName ?? 0), "Chuu");
      assert.strictEqual(texts.get(chuu?.birthday ?? 0), "1999-10-20");
      assert.strictEqual(texts.get(chuu?.debutAlbum ?? 0), "-");

      const [card, ...otherCards] = yield* changedRows(revision, "cdd");
      assert.deepStrictEqual(otherCards, []);
      assert.deepInclude(card, {
        code: 50_001,
        artistID: 50_001,
        theme: 1001,
        percentage: 1,
        sellStartAt: null,
        cardImageLarge: urlOf("/custom/l.png"),
      });
      const [song] = yield* changedRows(revision, "msd");
      assert.strictEqual(song?.artistCode, "[1,2,3,4,5,6,7,8,9,50001,10,11]");
      assert.deepStrictEqual(yield* changedRows(revision, "tmd"), []);
    }),
  );

  it.effect("put another background behind all songs of a group", () =>
    Effect.gen(function* () {
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        groups: ORIGINAL_CATALOG.groups.map((group) => ({ ...group, background: "/new.png" })),
      });
      const [song] = yield* changedRows(revision, "msd");
      assert.include(song?.image, "/new.png");
      assert.strictEqual(song?.artistCode, "[1]");
      assert.deepStrictEqual(yield* changedRows(revision, "grd"), []);
    }),
  );

  it.effect(
    "move a theme and a song to another group, without the cards that have no place there",
    () =>
      Effect.gen(function* () {
        const code = 50_003;
        const moved = [2, 3, 4].map((artist, index) => member(code + index, artist));
        const placeOf = new Map(moved.map((row) => [row.artist, row.code]));
        const revision = yield* publish(ORIGINAL_CONTENT, {
          ...ORIGINAL_CATALOG,
          groups: [
            ...ORIGINAL_CATALOG.groups,
            {
              code,
              name: "Hyper-Ego",
              emblem: "/emblem.png",
              cover: "/cover.png",
              background: "/hyper-ego.png",
              album: null,
              members: moved,
            },
          ],
          releases: ORIGINAL_CATALOG.releases.map((release) => ({
            ...release,
            themes: release.themes.map((theme) =>
              theme.code === 1002
                ? {
                    ...theme,
                    group: code,
                    cards: theme.cards.flatMap((card) => {
                      const place = placeOf.get(card.member);
                      return place === undefined ? [] : [{ ...card, member: place }];
                    }),
                  }
                : theme,
            ),
          })),
          songs: ORIGINAL_CATALOG.songs.map((song) => ({ ...song, group: code })),
        });
        const changed = yield* changedRows(revision, "cdd");
        assert.deepStrictEqual(
          changed.map((row) => [row.code, row.groupID, row.artistID]),
          [
            [1202, code, code],
            [1203, code, code + 1],
            [1204, code, code + 2],
          ],
        );
        const file = yield* (yield* LiveTables).file(revision, "cdd.json.gz");
        const codes = (yield* decode(file ?? new Uint8Array())).map((row) => row.code);
        assert.isFalse(codes.includes(1201));
        assert.isTrue(codes.includes(1001));

        const [song] = yield* changedRows(revision, "msd");
        assert.deepInclude(song, {
          groupData: code,
          artistCode: JSON.stringify(moved.map((row) => row.code)),
        });
        assert.include(song?.image, "/hyper-ego.png");
        const texts = new Map(
          (yield* changedRows(revision, "lcd")).map((row) => [row.code, row.enUS]),
        );
        assert.strictEqual(texts.get(song?.localeDisplayGroupName ?? 0), "Hyper-Ego");
        const catalog = yield* Catalog;
        assert.strictEqual(catalog.songs.get(1)?.groupData, code);
        assert.isFalse(catalog.cards.has(1201));
        assert.isTrue(catalog.cards.has(30_001));
      }),
  );

  it.effect("replace names and pictures of the original game", () =>
    Effect.gen(function* () {
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        artists: ORIGINAL_CATALOG.artists.map((artist) =>
          artist.name === "Olivia Hye" ? { ...artist, name: "Hyeju" } : artist,
        ),
        groups: ORIGINAL_CATALOG.groups.map((group) => ({ ...group, name: "[++]" })),
        releases: ORIGINAL_CATALOG.releases.map((release) => ({
          ...release,
          themes: release.themes.map((theme) => ({
            ...theme,
            cards: theme.cards.map((card) =>
              card.code === 1001 ? { ...card, large: "/custom/new.png" } : card,
            ),
          })),
        })),
      });
      const texts = new Map(
        (yield* changedRows(revision, "lcd")).map((row) => [row.code, row.enUS]),
      );
      const [hyeju, ...otherMembers] = yield* changedRows(revision, "atd");
      assert.deepStrictEqual(otherMembers, []);
      assert.strictEqual(texts.get(hyeju?.localeName ?? 0), "Hyeju");
      const [group] = yield* changedRows(revision, "grd");
      const [song] = yield* changedRows(revision, "msd");
      assert.strictEqual(texts.get(group?.localeName ?? 0), "[++]");
      assert.strictEqual(song?.localeDisplayGroupName, group?.localeName);
      assert.strictEqual(song?.artistCode, "[1]");
      const [card] = yield* changedRows(revision, "cdd");
      assert.deepInclude(card, { code: 1001, cardImageLarge: urlOf("/custom/new.png") });
    }),
  );

  it.effect("add a new group with card edges, a limited theme and its packs", () =>
    Effect.gen(function* () {
      const code = 50_002;
      const members = [20, 21, 22].map((artist, index) => member(code + index, artist));
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          themes: [{ id: 9, release: code, startsOn: "1970-01-05", endsOn: "1970-01-12" }],
          lastThemeId: 9,
        },
        {
          ...ORIGINAL_CATALOG,
          artists: [
            ...ORIGINAL_CATALOG.artists,
            ...members.map(({ artist }) => ({
              code: artist,
              name: `Artist ${artist}`,
              birthday: null,
              debutedOn: null,
              debutAlbum: null,
            })),
          ],
          groups: [
            ...ORIGINAL_CATALOG.groups,
            {
              code,
              name: "Loossemble",
              emblem: "/custom/e.png",
              cover: "/custom/f.png",
              background: "/custom/g.png",
              album: null,
              members,
            },
          ],
          edges: [
            ...ORIGINAL_CATALOG.edges,
            {
              code: 1_001,
              name: "Orbit",
              pictures: {
                C: "/custom/1.png",
                B: "/custom/2.png",
                A: "/custom/3.png",
                S: "/custom/4.png",
                R: "/custom/5.png",
              },
            },
          ],
          releases: [
            ...ORIGINAL_CATALOG.releases,
            {
              id: code,
              isLimited: true,
              tenOffer: null,
              oneOffer: null,
              tenPicture: "/custom/ten.png",
              onePicture: "/custom/one.png",
              backdrop: "/custom/back.png",
              releasedAt: MONDAY,
              themes: [
                {
                  code,
                  name: "Orbit's Dream",
                  group: code,
                  edges: 1_001,
                  smallName: "/custom/a.png",
                  largeName: "/custom/b.png",
                  cards: [{ ...CHUU_CARD, code, member: code }],
                },
              ],
            },
          ],
        },
      );
      const [group] = yield* changedRows(revision, "grd");
      assert.deepInclude(group, { code, equipableSlot: 3, groupType: 1, orderIndex: 1_001 });
      assert.strictEqual((yield* changedRows(revision, "atd")).length, 3);
      const [edges] = yield* changedRows(revision, "ttd");
      assert.deepInclude(edges, { code: 1_001, gradeR: urlOf("/custom/5.png") });
      const [theme] = yield* changedRows(revision, "tmd");
      assert.deepInclude(theme, {
        code,
        themeTypeCode: 1_001,
        limitedType: 1,
        themePercentage: 0,
        nameImageSmall: urlOf("/custom/a.png"),
      });
      const [card] = yield* changedRows(revision, "cdd");
      assert.deepInclude(card, { code, groupID: code, percentage: 0, sellStartAt: MONDAY });

      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      assert.deepInclude(texts.get(theme?.localeName ?? 0), {
        enUS: "Orbit's Dream",
        koKR: "Orbit's Dream",
      });
      const [ten, one] = yield* changedRows(revision, "rcs");
      assert.deepInclude(texts.get(ten?.description ?? 0), {
        enUS: "Chance for Limited Theme\n'Orbit's Dream'!\n2x Chance for Prism!",
      });
      assert.deepInclude(texts.get(one?.description ?? 0), {
        enUS: "Chance for Limited Theme\n'Orbit's Dream'!",
      });
      assert.deepInclude(ten, {
        productImage: urlOf("/custom/ten.png"),
        productBgImage: urlOf("/custom/back.png"),
        descriptionImage: null,
      });
      assert.deepInclude(one, { productImage: urlOf("/custom/one.png") });
    }),
  );

  it.effect("list each run of an event with its dates, and keep the ones that are over", () =>
    Effect.gen(function* () {
      const boxes = {
        normalBox: ORIGINAL_BOXES.normal,
        premiumBox: { ...ORIGINAL_BOXES.premium, hours: 1 },
      };
      const run = { kind: "collecting", event: CANDLES.code } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [
            { ...run, id: 1, startsAt: "1969-12-15T14:00", endsAt: "1969-12-31T09:30" },
            { ...run, id: 2, startsAt: "2026-12-25T00:00", endsAt: "2027-01-05T14:00" },
          ],
          lastEventId: 2,
        },
        { ...ORIGINAL_CATALOG, events: [{ ...CANDLES, ...boxes }] },
      );
      const [over, listed, ...others] = yield* changedRows(revision, "emt");
      assert.deepStrictEqual(others, []);
      assert.strictEqual(over?.code, 10_001);
      assert.deepInclude(listed, {
        code: 10_002,
        eventType: 1,
        eventCode: 10_002,
        eventStartAt: Date.UTC(2026, 11, 24, 15),
        eventEndAt: Date.UTC(2027, 0, 5, 5),
        eventImageMain: urlOf("/banner.png"),
      });
      const [, event] = yield* changedRows(revision, "cet");
      assert.deepInclude(event, {
        code: 10_002,
        openItemValue1: 70,
        openItemValue2: 300,
        openItemValue3: 50,
        openItemCooltime2: 1,
        openItemMaxcount: 5,
        eventItemImage: urlOf("/candle.png"),
      });

      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0);
      assert.deepInclude(textOf(listed?.eventNameLocale), {
        enUS: "Candle Collecting",
        koKR: "캔들 모으기",
      });
      assert.deepInclude(textOf(event?.eventDescLocale), {
        enUS: "Event Period : Dec 25 (Fri) ~ Jan 5 (Tue) 2 PM KST",
        koKR: "이벤트 기간 : 12. 25. (금) ~ 1. 5. (화) 오후 2시까지",
      });
      assert.deepInclude(textOf(over?.helpDescLocale), {
        enUS: "Collect candles!\nDec 15 (Mon) ~ Dec 31 (Wed) 9:30 AM KST",
        koKR: "Collect candles!\nDec 15 (Mon) ~ Dec 31 (Wed) 9:30 AM KST",
      });
      // The game shows the same two texts for all events, and its own one fits the normal box
      assert.isUndefined(textOf(21_700_304));
      const odds = JSON.stringify(textOf(21_700_305));
      for (const line of ["100 to 300 diamonds (2%)", "One is free every hour.", "up to 5 a day"])
        assert.include(odds, line);
      assert.notInclude(odds, "Candle Collecting");
    }),
  );

  it.effect("describe the boxes of each event that is still to come, if they differ", () =>
    Effect.gen(function* () {
      const candle = {
        ...CANDLES,
        normalBox: ORIGINAL_BOXES.normal,
        premiumBox: ORIGINAL_BOXES.premium,
      };
      const moon = {
        ...candle,
        code: 10_001,
        name: { english: "Moon Collecting", korean: null },
        normalBox: {
          price: 20,
          contents: [{ weight: 1, prize: { kind: "theme_changer" as const, quantity: 1 } }],
        },
      };
      const collecting = { kind: "collecting", startsAt: "2026-12-25T00:00" } as const;
      const events = [
        { ...collecting, id: 1, event: candle.code, endsAt: "2027-01-05T14:00" },
        {
          ...collecting,
          id: 2,
          event: moon.code,
          startsAt: "2027-01-06T00:00",
          endsAt: "2027-01-12T14:00",
        },
      ];
      const revision = yield* publish(
        { ...ORIGINAL_CONTENT, events, lastEventId: 2 },
        { ...ORIGINAL_CATALOG, events: [candle, moon] },
      );
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const odds = JSON.stringify(texts.get(21_700_304)?.enUS);
      const candles = odds.indexOf("Candle Collecting\\nDec 25 (Fri) ~ Jan 5 (Tue) 2 PM KST");
      const moons = odds.indexOf("Moon Collecting\\nJan 6 (Wed) ~ Jan 12 (Tue) 2 PM KST");
      assert.isAtLeast(candles, 0);
      assert.isAbove(moons, candles);
      assert.include(odds.slice(candles, moons), "50 to 100 diamonds (2%)");
      assert.include(odds.slice(moons), "1 theme exchanger (100%)");
      assert.isUndefined(texts.get(21_700_305));
    }),
  );

  it.effect(
    "have the missions of a run that is not over, with the game's own texts and pictures",
    () =>
      Effect.gen(function* () {
        const run = { kind: "missions", event: PLAY_MISSIONS.code } as const;
        const revision = yield* publish(
          {
            ...ORIGINAL_CONTENT,
            events: [
              { ...run, id: 3, startsAt: "1969-12-01T14:00", endsAt: "1969-12-10T14:00" },
              { ...run, id: 4, startsAt: "2026-12-25T00:00", endsAt: "2027-01-05T14:00" },
            ],
            lastEventId: 4,
            themes: [{ id: 9, release: 7002, startsOn: "2026-12-28", endsOn: "2027-01-28" }],
          },
          { ...ORIGINAL_CATALOG, events: [PLAY_MISSIONS] },
        );
        const listed = yield* changedRows(revision, "emt");
        assert.deepStrictEqual(
          listed.map(({ code }) => code),
          [10_003, 10_004],
        );
        assert.deepInclude(listed[1], {
          eventType: 2,
          eventCode: 10_004,
          eventImageMain: urlOf("/play.png"),
          eventImageHead: urlOf("/play.png"),
          eventImageTail: urlOf("/play_footer.png"),
          eventImageTailbg: urlOf("/play_backdrop.png"),
        });

        const rows = yield* changedRows(revision, "emd");
        assert.deepStrictEqual(
          rows.map(({ code, eventCode, groupCode, orderIndex, value, uri }) => [
            code,
            eventCode,
            groupCode,
            orderIndex,
            value,
            uri,
          ]),
          [
            [10_001, 10_004, 1, 1, 2, "ss://selectmusic?music=1&difficult=2"],
            [10_002, 10_004, 1, 2, 1, null],
            [10_003, 10_004, 1, 3, 2, null],
            [10_004, 10_004, 2, 1, 5, "ss://store?menu=101"],
            [10_005, 10_004, 2, 2, 4, null],
            // The last page
            [10_006, 10_004, 3, 1, 0, null],
          ],
        );
        const [first, second, bonus, , grand] = rows;
        const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
        const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
        assert.deepInclude(first, { titleLocale: 3, descLocale: 2, itemIcon: 227 });
        assert.strictEqual(textOf(first?.tabTitleLocale), "Mission 1");
        assert.strictEqual(first?.backgroundImage, urlOf("/play_1.png"));
        assert.deepInclude(second, { tabTitleLocale: null, backgroundImage: null });
        assert.deepInclude(bonus, { itemIcon: 1655, itemName: 5, rewardQuantity: 1 });
        assert.strictEqual(textOf(bonus?.descLocale), "Clear all 2 missions above");
        assert.strictEqual(textOf(grand?.itemName), "R Grade Card");
      }),
  );

  it.effect("have the levels, missions and rewards of a star pass that is not over", () =>
    Effect.gen(function* () {
      const run = { kind: "star_pass", event: PLAY_PASS.code } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [
            { ...run, id: 5, startsAt: "1969-12-01T14:00", endsAt: "1969-12-10T14:00" },
            { ...run, id: 6, startsAt: "2026-12-25T00:00", endsAt: "2027-01-08T14:00" },
          ],
          lastEventId: 6,
        },
        { ...ORIGINAL_CATALOG, events: [PLAY_PASS] },
      );
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
      const [over, listed, ...others] = yield* changedRows(revision, "emt");
      assert.deepStrictEqual(others, []);
      assert.strictEqual(over?.code, 10_005);
      assert.deepInclude(listed, {
        eventType: 3,
        eventCode: 10_006,
        eventImageMain: urlOf("/pass.png"),
      });
      assert.strictEqual(textOf(listed?.eventNameLocale), "Play Star Pass");

      assert.deepStrictEqual(yield* changedRows(revision, "sps"), [
        {
          code: 10_006,
          passMaxTier: 12,
          tierPrice: 100,
          passStartAt: Date.UTC(2026, 11, 24, 15),
          passEndAt: Date.UTC(2027, 0, 8, 5),
          analyticsData: "",
        },
      ]);

      const free = yield* changedRows(revision, "fpr");
      assert.deepStrictEqual(
        free
          .slice(0, 4)
          .map((row) => [
            row.code,
            row.passTier,
            row.passExperience,
            row.passCumulativeExperience,
            row.freePassItemIcon,
            row.freePassRewardQuantity,
          ]),
        [
          // With the picture that an original pass had for the same
          [10_001, 1, 100, 0, 1501, 1_000],
          [10_002, 2, 100, 100, null, null],
          [10_003, 3, 100, 200, 209, 5],
          [10_004, 4, 100, 300, 1501, 1_000],
        ],
      );
      const premium = yield* changedRows(revision, "ppr");
      assert.strictEqual(premium.length, 12);
      assert.deepStrictEqual(
        premium.flatMap((row) => (row.preview ? [[row.passTier, row.previewImage]] : [])),
        [
          [3, urlOf("/pass_pack.png")],
          [12, urlOf("/pass_best.png")],
        ],
      );
      assert.deepInclude(premium[0], {
        starPassID: 10_006,
        premiumPassItemIcon: 1500,
        premiumPassQuantity: 20,
      });

      const missions = yield* changedRows(revision, "pms");
      assert.deepStrictEqual(
        missions
          .filter((_, index) => index < 3 || index > 13)
          .map((row) => [
            row.code,
            row.weeklyMissionType,
            row.dailyMissionType,
            row.orderIndex,
            row.value,
            row.rewardQuantity,
          ]),
        [
          [10_001, 0, 0, 1, 1, 50],
          [10_002, 0, 0, 2, 1, 30],
          [10_003, 0, 1, 1, 1, 50],
          [10_015, 1, null, 1, 2, 200],
          [10_016, 2, null, 1, 5, 300],
        ],
      );
      assert.deepInclude(missions[0], { titleLocale: 3, itemIcon: 966, starPassID: 10_006 });
      assert.strictEqual(textOf(missions[0]?.descLocale), "Clear song 1 time");

      // The premium side is an offer for diamonds, in a tab of its own
      const [offer, ...more] = yield* changedRows(revision, "rcs");
      assert.deepStrictEqual(more, []);
      assert.deepInclude(offer, {
        code: 2_006,
        storeMenuID: 102,
        price: 1_000,
        paymentType: 1,
        sellType: 0,
        sku: null,
        buyCount: 1,
        onedaySell: false,
        linkData: null,
        descriptionType: 1,
        sellStartAt: Date.UTC(2026, 11, 24, 15),
        sellEndAt: Date.UTC(2027, 0, 8, 5),
        productImage: urlOf("/pass_shop.png"),
      });
      assert.strictEqual(textOf(offer?.productName), "Play Star Pass");
      assert.strictEqual(textOf(offer?.productDescription), "Premium Pass\n'Play Star Pass'");
      assert.include(textOf(offer?.description), "Dec 25 (Fri) ~ Jan 8 (Fri) 2 PM KST");
      assert.deepStrictEqual(yield* changedRows(revision, "smp"), [
        { code: 102, tabName: 31_015_018 },
      ]);
      // What the button inside of the pass says instead
      assert.include(textOf(181_450_033), "in the shop");
      const all = yield* (yield* LiveTables).file(revision, "lcd.json.gz");
      const codes = (all === undefined ? [] : yield* decode(all)).map(({ code }) => code);
      assert.strictEqual(new Set(codes).size, codes.length);
    }),
  );

  it.effect("have the days of calendars that are not over, and never open a shop after them", () =>
    Effect.gen(function* () {
      const run = { kind: "calendar", event: PLAY_CALENDAR.code } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [
            { ...run, id: 5, startsAt: "1969-12-01T14:00", endsAt: "1969-12-10T14:00" },
            { ...run, id: 6, startsAt: "2026-12-25T00:00", endsAt: "2027-01-08T14:00" },
          ],
          lastEventId: 6,
        },
        { ...ORIGINAL_CATALOG, events: [PLAY_CALENDAR] },
      );
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
      const [listed, ...others] = yield* changedRows(revision, "amt");
      assert.deepStrictEqual(others, []);
      assert.deepInclude(listed, {
        code: 10_006,
        attendanceType: 0,
        attendanceGroup: 10_006,
        StartAt: Date.UTC(2026, 11, 24, 15),
        EndAt: Date.UTC(2027, 0, 8, 5),
      });
      assert.strictEqual(textOf(listed?.attendanceTitleLocale), "Play Attendance");
      assert.include(textOf(listed?.attendanceDescripLocale), "Dec 25 (Fri) ~ Jan 8 (Fri)");
      assert.include(textOf(listed?.description), "Event Period Dec 25 (Fri)");
      // The game's list of events has no calendars
      assert.deepStrictEqual(yield* changedRows(revision, "emt"), []);

      const days = yield* changedRows(revision, "eat");
      assert.deepStrictEqual(
        days.map((day) => [
          day.attendanceGroup,
          day.days,
          day.popupStoreType,
          day.headerIcon,
          day.rewardIcon1,
          day.rewardQuantity1,
          day.rewardQuantityShow1,
          day.rewardIcon2,
          day.rewardIcon3,
        ]),
        [
          [10_006, 1, false, 1500, 1500, 15, true, null, null],
          // Two things on one day are a present
          [10_006, 2, false, 1504, 1501, 2_000, true, 209, null],
          [10_006, 3, false, 1506, 1506, 1, true, null, null],
          // A number would cover this picture
          [10_006, 4, false, 1308, 1308, 1, false, null, null],
        ],
      );
      assert.strictEqual(new Set(days.map(({ code }) => code)).size, days.length);
      assert.deepStrictEqual(yield* changedRows(revision, "cad"), []);
    }),
  );

  it("hide a number in a calendar that would cover the picture and says nothing", () => {
    const isShown = (prize: CalendarPrize) => calendarLook(prize).isNumberShown;
    const card = { kind: "single_cards", pool: { kind: "limited" }, isPrism: false } as const;
    assert.isFalse(isShown({ ...card, grade: 2, quantity: 1 }));
    assert.isTrue(isShown({ ...card, grade: 2, quantity: 3 }));
    // This one has room below
    assert.isTrue(isShown({ ...card, grade: 1, quantity: 1 }));
    assert.isFalse(isShown({ kind: "theme_changer", quantity: 1 }));
    assert.isTrue(isShown({ kind: "theme_changer", quantity: 2 }));
    // The picture of a pack has the number in it
    assert.isFalse(isShown({ kind: "pack", pack: "normal", pool: { kind: "regular" }, size: 5 }));
  });

  it.effect("only have gifts for new and returning players when those are on", () =>
    Effect.gen(function* () {
      const { welcome, comeback } = ORIGINAL_CONTENT;
      const off = yield* publish({ ...ORIGINAL_CONTENT, comeback: { ...comeback, daysAway: 60 } });
      for (const table of ["amt", "eat", "cad"] as const)
        assert.deepStrictEqual(yield* changedRows(off, table), []);

      const revision = yield* publish({
        ...ORIGINAL_CONTENT,
        welcome: { ...welcome, isOn: true, lasts: 10 },
        comeback: { ...comeback, isOn: true },
      });
      const all = yield* (yield* LiveTables).file(revision, "lcd.json.gz");
      const texts = new Map(
        (all === undefined ? [] : yield* decode(all)).map((row) => [row.code, row.enUS]),
      );
      const [calendar] = yield* changedRows(revision, "amt");
      assert.deepInclude(calendar, {
        code: 3,
        attendanceGroup: 2,
        attendanceTitleLocale: 3,
        StartAt: 1,
        EndAt: 4_102_444_800_000,
      });
      assert.include(texts.get(calendar?.attendanceDescripLocale ?? 0), "total of 7 special gifts");
      assert.include(texts.get(calendar?.description ?? 0), "For 10 days, you can redeem");

      const days = yield* changedRows(revision, "eat");
      assert.deepStrictEqual(
        days.map(({ attendanceGroup, days: day, popupStoreType, headerIcon }) => [
          attendanceGroup,
          day,
          popupStoreType,
          headerIcon,
        ]),
        [1506, 1501, 1515, 1516, 1501, 214, 1500].map((icon, index) => [2, index + 1, false, icon]),
      );
      // The original days opened a shop for real money
      const file = yield* (yield* LiveTables).file(revision, "eat.json.gz");
      const isOpening = (file === undefined ? [] : yield* decode(file)).some(
        ({ popupStoreType }) => popupStoreType,
      );
      assert.isFalse(isOpening);

      const [gifts] = yield* changedRows(revision, "cad");
      assert.deepInclude(gifts, {
        code: 0,
        iconType1: 2,
        icon1: 209 + 4,
        quantity1: 5,
        iconType2: 0,
        quantity2: 50,
        quantity3: 25_000,
        quantity7: 10,
      });
      assert.strictEqual(texts.get(gifts?.localeName2 ?? 0), "{0} Diamonds");
    }),
  );

  it.effect("never offer a star pass for real money", () =>
    Effect.gen(function* () {
      const run = { kind: "star_pass", startsAt: "2026-12-25T00:00" } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [
            { ...run, id: 7, event: PLAY_PASS.code, endsAt: "2027-01-08T14:00" },
            { ...run, id: 8, event: 5, endsAt: "2090-01-08T14:00" },
          ],
          lastEventId: 8,
        },
        { ...ORIGINAL_CATALOG, events: [PLAY_PASS, { ...PLAY_PASS, code: 5 }] },
      );
      const rows = yield* changedRows(revision, "spi");
      // The game stops without a row for each pass and device
      assert.deepStrictEqual(
        rows.map(({ starPassID, targetDevice }) => [starPassID, targetDevice]),
        [
          [10_007, 1],
          [10_007, 2],
          [10_008, 1],
          [10_008, 2],
        ],
      );
      for (const { sellStartAt, sellEndAt, passSku } of rows) {
        assert.strictEqual(sellStartAt, Date.UTC(2100, 0, 1));
        assert.isNull(sellEndAt);
        assert.match(JSON.stringify(passSku), /^"not\.for\.sale\.\d+"$/);
      }
      // The game cannot start if two products have the same name
      assert.strictEqual(new Set(rows.map(({ passSku }) => passSku)).size, rows.length);
      for (const offer of yield* changedRows(revision, "rcs"))
        assert.deepInclude(offer, { sku: null, sellType: 0, paymentType: 1 });
    }),
  );

  it.effect("sell new wallpapers in a tab of their own, and link rewards to their event", () =>
    Effect.gen(function* () {
      const price = { currency: "rhythm_point", amount: 5_000 } as const;
      const always = { kind: "sale", price, startsAt: null, endsAt: null } as const;
      const limited = {
        ...always,
        price: { ...price, currency: "diamond" },
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-01-05T14:00",
      } as const;
      const run = { kind: "missions", event: PLAY_MISSIONS.code } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [{ ...run, id: 9, startsAt: "2026-12-25T00:00", endsAt: "2027-01-05T14:00" }],
          lastEventId: 9,
        },
        {
          ...ORIGINAL_CATALOG,
          events: [PLAY_MISSIONS],
          wallpapers: [
            ...ORIGINAL_CATALOG.wallpapers,
            wallpaper(10_001, always),
            wallpaper(10_002, limited),
            wallpaper(10_003, { kind: "reward" }),
          ],
        },
      );
      const pictures = yield* changedRows(revision, "lbg");
      assert.deepStrictEqual(
        pictures.map(({ code }) => code),
        [10_001, 10_002, 10_003],
      );
      assert.deepInclude(pictures[0], {
        groupID: 1001,
        bgImageSmall: urlOf("/bg_s_10001.png"),
        bgImageLarge: urlOf("/bg_l_10001.png"),
      });

      const [ofEvent, first, second, third, ...others] = yield* changedRows(revision, "lbs");
      assert.deepStrictEqual(others, []);
      // An original one, whose event is on again
      assert.deepInclude(ofEvent, {
        code: 1012,
        sellType: 2,
        isLink: true,
        eventManagementID: 10_009,
        sellStartAt: null,
        sellEndAt: Date.UTC(2027, 0, 5, 5),
      });
      const forNothing = { bgSku: null, isNonPurchasable: null };
      assert.deepInclude(first, {
        ...forNothing,
        code: 10_001,
        lobbyBgID: 10_001,
        storeMenuID: 7002,
        sellType: 0,
        paymentCategory: 10,
        bgPrice: 5_000,
        sellStartAt: null,
        sellEndAt: null,
        orderIndex: -1,
      });
      assert.deepInclude(second, {
        ...forNothing,
        storeMenuID: 7002,
        sellType: 1,
        paymentCategory: 9,
        sellStartAt: Date.UTC(2026, 11, 24, 15),
        sellEndAt: Date.UTC(2027, 0, 5, 5),
        orderIndex: -2,
      });
      // The game stops if the event of a reward does not exist
      assert.deepInclude(third, {
        ...forNothing,
        storeMenuID: 7001,
        sellType: 2,
        bgPrice: 0,
        isLink: false,
        eventManagementID: 122,
        sellEndAt: null,
      });
      assert.deepStrictEqual(yield* changedRows(revision, "smp"), [
        { code: 7002, tabName: 64_200_017, orderIndex: 2, tabGroup: 7, storeType: 9 },
      ]);

      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
      assert.strictEqual(textOf(pictures[0]?.bgName), "Wallpaper 10001");
      assert.include(textOf(ofEvent?.description), "Reward from 'Play Missions'");
      assert.include(textOf(ofEvent?.description), "Dec 25 (Fri) ~ Jan 5 (Tue) 2 PM KST");
      assert.include(textOf(first?.description), "after you buy it");
      assert.include(textOf(third?.description), "is a reward");
    }),
  );

  it.effect("show a present for a set of pictures, and never somebody else's face", () =>
    Effect.gen(function* () {
      const [tab] = PLAY_MISSIONS.tabs;
      const [mission] = tab?.missions ?? [];
      if (tab === undefined || mission === undefined)
        return yield* Effect.die("the example has missions");
      const reward = { kind: "profile_set", code: 25_005 } as const;
      const run = { kind: "missions", event: PLAY_MISSIONS.code } as const;
      const revision = yield* publish(
        {
          ...ORIGINAL_CONTENT,
          events: [{ ...run, id: 9, startsAt: "2026-12-25T00:00", endsAt: "2027-01-05T14:00" }],
          lastEventId: 9,
        },
        {
          ...ORIGINAL_CATALOG,
          events: [{ ...PLAY_MISSIONS, tabs: [{ ...tab, missions: [{ ...mission, reward }] }] }],
        },
      );
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const [row] = yield* changedRows(revision, "emd");
      assert.deepInclude(row, { itemIcon: 1841, rewardQuantity: 1 });
      assert.strictEqual(texts.get(row?.itemName ?? 0)?.enUS, "'HEAT' Profile Pictures");
    }),
  );

  it.effect("call an original wallpaper by our name once players get it in another way", () =>
    Effect.gen(function* () {
      const price = { currency: "diamond", amount: 400 } as const;
      const sale = { kind: "sale", price, startsAt: null, endsAt: null } as const;
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        wallpapers: ORIGINAL_CATALOG.wallpapers.map((one) =>
          one.code === 1012 ? { ...one, access: sale } : one,
        ),
      });
      // The name in the game's files says that it is from an event
      const [row, ...others] = yield* changedRows(revision, "lbg");
      assert.deepStrictEqual(others, []);
      const texts = new Map((yield* changedRows(revision, "lcd")).map((text) => [text.code, text]));
      assert.strictEqual(row?.code, 1012);
      assert.strictEqual(texts.get(row?.bgName ?? 0)?.enUS, "Wallpaper 1012");
      const [store] = yield* changedRows(revision, "lbs");
      assert.deepInclude(store, { code: 1012, storeMenuID: 7002, sellType: 0, bgSku: null });
    }),
  );

  it.effect("name the pictures of new sets, and of all sets in an offer", () =>
    Effect.gen(function* () {
      const set = {
        code: 50_001,
        name: "Anniversary",
        group: 1001,
        pictures: [{ code: 50_001, member: 3, picture: "/custom/face.png" }],
      };
      const bundle: Bundle = {
        code: 20_001,
        name: { english: "HEAT Set", korean: "HEAT 세트" },
        text: { english: "All of HEAT!", korean: null },
        picture: "/custom/offer.png",
        price: { currency: "rhythm_point", amount: 5_000 },
        contents: [
          { kind: "profile_set", code: 25_005 },
          { kind: "background", code: 1012 },
        ],
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-01-05T14:00",
      };
      const over = {
        ...bundle,
        code: 20_002,
        startsAt: "1969-01-01T00:00",
        endsAt: "1969-01-02T00:00",
      };
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        profileSets: [...ORIGINAL_CATALOG.profileSets, set],
        bundles: [bundle, over],
      });
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
      const pictures = yield* changedRows(revision, "prd");
      assert.deepStrictEqual(
        pictures.map(({ code, name }) => [code, textOf(name)]),
        [
          [1012, "HEAT: HeeJin"],
          [1013, "HEAT: HyunJin"],
          [50_001, "Anniversary: HaSeul"],
        ],
      );
      assert.deepInclude(pictures[2], {
        groupID: 1001,
        artistID: 3,
        eventType: 50_001,
        purchase: 0,
        profileImage: urlOf("/custom/face.png"),
      });

      const [offer, ...others] = yield* changedRows(revision, "rcs");
      assert.deepStrictEqual(others, []);
      assert.deepInclude(offer, {
        code: 20_001,
        storeMenuID: 103,
        sku: null,
        sellType: 0,
        paymentType: 3,
        paymentIcon: 609,
        price: 5_000,
        buyCount: 1,
        onedaySell: false,
        pointReward: null,
        descriptionType: 1,
        descriptionImage: null,
        sellStartAt: Date.UTC(2026, 11, 24, 15),
        sellEndAt: Date.UTC(2027, 0, 5, 5),
        productImage: urlOf("/custom/offer.png"),
      });
      assert.deepInclude(texts.get(offer?.productName ?? 0), {
        enUS: "HEAT Set",
        koKR: "HEAT 세트",
      });
      assert.strictEqual(textOf(offer?.productDescription), "All of HEAT!");
      for (const line of ["Profile Set 'HEAT'", "Wallpaper 'Wallpaper 1012'", "Profile > [+ +]"])
        assert.include(textOf(offer?.description), line);
      assert.deepStrictEqual(yield* changedRows(revision, "smp"), [
        { code: 103, tabName: 64_200_082 },
      ]);
    }),
  );

  it.effect("have artist packs without a voice, and take others off sale", () =>
    Effect.gen(function* () {
      const [original] = ORIGINAL_CATALOG.artistPacks;
      if (original === undefined) return yield* Effect.die("there is an artist pack");
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        artistPacks: [
          { ...original, isOnSale: false },
          {
            ...original,
            code: 1_001,
            name: "HyunJin ARTIST PACK",
            artist: 2,
            voice: { isUsed: false, clips: NO_CLIPS },
          },
        ],
      });
      const [pack, ...others] = yield* changedRows(revision, "atp");
      assert.deepStrictEqual(others, []);
      assert.deepInclude(pack, {
        code: 1_001,
        artist: 2,
        playType: 2,
        signatureUse: true,
        voiceUse: false,
        UIReadyBT: urlOf("/r.png"),
        // The game stops if somebody listens to a preview that is not there
        voicePreview: [urlOf("/custom/silence.ogg")],
        voiceReady: null,
        voiceChallRetry: null,
      });

      // One that starts later would be hidden from its owners too, and the list would never stand still
      const store = yield* changedRows(revision, "ats");
      assert.deepStrictEqual(
        store.map(({ code, artistPackID, targetDevice, SellEndAt }) => [
          code,
          artistPackID,
          targetDevice,
          SellEndAt,
        ]),
        [
          [21, 7, undefined, 1_577_836_800_000],
          [22, 7, undefined, 1_577_836_800_000],
          [23, 7, undefined, 1_577_836_800_000],
          [3_003, 1_001, 0, null],
          [3_004, 1_001, 1, null],
          [3_005, 1_001, 2, null],
        ],
      );
      assert.isTrue(store.every(({ sellStartAt }) => sellStartAt === null));
      assert.deepInclude(store[3], { sku: null, paymentType: 1, price: 100, group: 1001 });
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const textOf = (code: Schema.Json | undefined) => texts.get(code ?? 0)?.enUS;
      assert.strictEqual(textOf(store[3]?.productName), "HyunJin ARTIST PACK");
      const description = textOf(store[3]?.description);
      assert.include(description, "Apply artist handwritings\non various places");
      assert.notInclude(description, "Voice");
      assert.strictEqual(store[0]?.productName, 12);
    }),
  );

  it.effect("only have other daily missions after a change", () =>
    Effect.gen(function* () {
      const same = yield* publish({ ...ORIGINAL_CONTENT, lastEventId: 50 });
      assert.deepStrictEqual(yield* changedRows(same, "mss"), []);

      const [first, ...others] = ORIGINAL_MISSIONS;
      if (first === undefined) return yield* Effect.die("there are daily missions");
      const weekly = others.map((mission) =>
        mission.code === 11 && mission.goal.kind === "songs" && mission.period === "weekly"
          ? { ...mission, goal: { ...mission.goal, songs: { kind: "any" } as const, count: 30 } }
          : mission,
      );
      const added = {
        ...first,
        code: 10_001,
        text: { english: "Collect {count} cards", korean: null },
        goal: { ...NEW_GOALS.cards, count: 1_500 },
        link: { kind: "shop", tab: "limited_packs" } as const,
      };
      const revision = yield* publish(
        { ...ORIGINAL_CONTENT, lastEventId: 50 },
        { ...ORIGINAL_CATALOG, missions: [added, first, ...weekly] },
      );
      const rows = new Map(
        (yield* changedRows(revision, "mss")).map((row) => [row.code, row] as const),
      );
      assert.strictEqual(rows.size, 11);
      // The others only move
      assert.deepStrictEqual(rows.get(1), { code: 1, orderIndex: 1, conditionCode: 1 });
      assert.deepInclude(rows.get(11), {
        type: 1,
        value: 30,
        descLocale: 4,
        conditionCode: 10_000,
        uri: "ss://selectmusic",
      });
      const texts = new Map((yield* changedRows(revision, "lcd")).map((row) => [row.code, row]));
      const mission = rows.get(10_001);
      assert.deepInclude(mission, { type: 0, value: 1_500, uri: "ss://store?menu=2000" });
      assert.strictEqual(texts.get(mission?.descLocale ?? 0)?.enUS, "Collect 1,500 cards");
    }),
  );

  it.effect("get a row for a new song, which looks like the others of its album", () =>
    Effect.gen(function* () {
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        songs: [...ORIGINAL_CATALOG.songs, GODDESS],
      });
      const [row, ...others] = yield* changedRows(revision, "msd");
      assert.deepStrictEqual(others, []);
      assert.deepInclude(row, {
        code: GODDESS.code,
        groupData: 1001,
        artistCode: "[1,2,3,4,5,6,7,8,9,10,11]",
        localeDisplayGroupName: 1,
        albumName: 1,
        album: `${CDN}album.png?v=1`,
        albumBgColor: "0x1c3f43FF",
        image: urlOf("/background.png"),
        sound: urlOf("/custom/audio.ogg"),
        seqHard: urlOf("/custom/hard.seq"),
        trackNumber: 4,
        musicType: "0",
        releaseDate: Date.UTC(2025, 5, 12, 15),
        easyPatternCount: 10,
        hardPatternCount: 616,
        isHidden: false,
        cardRotation: 2,
        // Before all original songs, and as hard as the hardest one with fewer notes
        orderIndex: -1,
        secondOrderIndex: 40,
        priorMusic: null,
      });
      const texts = new Map((yield* changedRows(revision, "lcd")).map((text) => [text.code, text]));
      assert.strictEqual(texts.get(row?.localeName ?? 0)?.enUS, "Goddess");
    }),
  );

  it.effect("keep original songs in their place, unless their album got a new one too", () =>
    Effect.gen(function* () {
      const placesIn = Effect.fnUntraced(function* (songs: GameCatalog["songs"]) {
        const revision = yield* publish(ORIGINAL_CONTENT, { ...ORIGINAL_CATALOG, songs });
        const rows = yield* changedRows(revision, "msd");
        return rows.map(({ code, orderIndex }) => [code, orderIndex]);
      });
      const newer = { ...GODDESS, code: GODDESS.code + 1 };
      const recorded = ORIGINAL_CATALOG.songs.map((song) => ({
        ...song,
        details: GODDESS.details,
      }));

      assert.deepStrictEqual(yield* placesIn([...ORIGINAL_CATALOG.songs, GODDESS, newer]), [
        [GODDESS.code, -1],
        [newer.code, -2],
      ]);
      // A new recording alone does not move a song
      assert.deepStrictEqual(yield* placesIn(recorded), [[1, undefined]]);
      // Right after the first new song of its album
      assert.deepStrictEqual(yield* placesIn([...recorded, GODDESS, newer]), [
        [1, -1],
        [GODDESS.code, -2],
        [newer.code, -3],
      ]);
    }),
  );

  it.effect("take the look of a new album, and keep hidden songs", () =>
    Effect.gen(function* () {
      const album = { picture: "/custom/icarus.png", colour: "#102030", textColour: "#ffffff" };
      const revision = yield* publish(ORIGINAL_CONTENT, {
        ...ORIGINAL_CATALOG,
        groups: ORIGINAL_CATALOG.groups.map((group) => ({ ...group, album })),
        songs: ORIGINAL_CATALOG.songs.map((song) => ({ ...song, isHidden: true })),
      });
      const [row] = yield* changedRows(revision, "msd");
      assert.deepInclude(row, {
        code: 1,
        isHidden: true,
        album: urlOf("/custom/icarus.png"),
        albumBgColor: "0x102030FF",
        albumFontColor: "0xffffffFF",
      });
    }),
  );
});
