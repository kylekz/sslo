import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import {
  type GameContent,
  ORIGINAL_CONTENT,
  type ProductTerms,
  withTerms,
} from "@sslo/content/GameContent";
import { packOffers } from "@sslo/content/offers";
import { Database } from "@sslo/database/Database";
import { cards, contentRevisions } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { eq } from "drizzle-orm";
import { DateTime, Effect, FileSystem, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import { createCipheriv, createDecipheriv } from "node:crypto";
import { AppConfig } from "../src/AppConfig.ts";
import { GRADE } from "../src/cards/grades.ts";
import { LiveContent } from "../src/content/LiveContent.ts";
import { LiveTables } from "../src/content/LiveTables.ts";
import { GameCode } from "../src/game/GameError.ts";
import { Content } from "../src/http/Content.ts";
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

/** HeeJin's two themes, for a week from Monday. */
const WITH_THEME: GameContent = {
  ...ORIGINAL_CONTENT,
  themes: [{ id: 3, release: 7002, startsOn: "1970-01-05", endsOn: "1970-01-12" }],
  lastThemeId: 3,
};
const [TEN, ONE] = packOffers(WITH_THEME).map(({ code }) => code);

const publish = Effect.fnUntraced(function* (content: GameContent) {
  const { db } = yield* Database;
  const publishedAt = DateTime.toDateUtc(yield* DateTime.now);
  yield* db.insert(contentRevisions).values({ content, publishedAt });
});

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

const CDN = "http://game.test/cdn/";

const encode = (rows: ReadonlyArray<{ readonly code: number }>) => {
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

/** The two old offers of HeeJin's release, one of which lost its picture. */
const OFFERS = [offer(1387, "kept"), offer(1388, "lost")];
const HEADPHONES = [
  { code: 3, productName: 181613000, price: 30, quantity: 60, sellStartAt: null, sellEndAt: null },
];

const FilesTest = Layer.effect(
  Content,
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const folder = yield* files.makeTempDirectoryScoped();
    yield* files.writeFile(`${folder}/rcs`, encode(OFFERS));
    yield* files.writeFile(`${folder}/hps`, encode(HEADPHONES));
    const index = new Map([
      ["/tables/rcs.json.gz", `${folder}/rcs`],
      ["/tables/hps.json.gz", `${folder}/hps`],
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
          SongData: table("msd"),
        },
      },
      readJson: () => Effect.die("not needed"),
      find: (path) => index.get(path),
    });
  }),
);

const TablesTest = LiveTables.layer.pipe(
  Layer.provideMerge(LiveContent.layer),
  Layer.provideMerge(FilesTest),
  Layer.provideMerge(Layer.effectDiscard(Database.migrate)),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer, ConfigTest)),
);

layer(TablesTest)("Published tables", (it) => {
  it.effect("only replace what changed, and stay available after the next publication", () =>
    Effect.gen(function* () {
      const tables = yield* LiveTables;
      const { publicUrl } = yield* AppConfig;
      assert.strictEqual((yield* tables.assetContext).version, 1);

      yield* TestClock.setTime(MONDAY);
      yield* publish(WITH_THEME);
      const { version, context } = yield* tables.assetContext;
      assert.notStrictEqual(version, 1);
      assert.strictEqual(
        context.RecommendStoreData?.file,
        `${publicUrl}/cdn/tables/r1/rcs.json.gz`,
      );
      assert.strictEqual(context.HeadphoneStoreData?.version, 1);
      assert.strictEqual(context.SongData?.version, 1);

      const file = yield* tables.file(1, "rcs.json.gz");
      const rows = yield* decode(file ?? new Uint8Array());
      assert.strictEqual(rows.length, 4);
      assert.deepInclude(rows[2], {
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
      assert.deepInclude(rows[3], {
        code: ONE,
        price: 15,
        buyCount: 10,
        onedaySell: true,
        descriptionType: 1,
        descriptionImage: null,
      });

      yield* TestClock.adjust("1 day");
      const headphones = { kind: "headphones", code: 3 } as const;
      yield* publish(
        withTerms(
          WITH_THEME,
          headphones,
          { price: 5, isOnSale: false },
          { price: 30, isOnSale: true },
        ),
      );
      const [changed] = yield* decode((yield* tables.file(2, "hps.json.gz")) ?? new Uint8Array());
      assert.deepInclude(changed, { price: 5, quantity: 60, sellStartAt: 4_102_444_800_000 });
      assert.isDefined(yield* tables.file(1, "rcs.json.gz"));
      assert.isUndefined(yield* tables.file(3, "rcs.json.gz"));
      assert.notStrictEqual((yield* tables.assetContext).version, version);
    }),
  );
});
