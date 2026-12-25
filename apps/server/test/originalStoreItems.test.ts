import { assert, layer } from "@effect/vitest";
import type { GameCatalog } from "@sslo/content/catalog";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { FIRST_BUNDLE, FIRST_NEW_WALLPAPER, VOICE_CLIPS } from "@sslo/content/storeItems";
import { readCatalog } from "@sslo/database/catalog";
import { Effect, Schema } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { artistPackEdits } from "../src/content/artistPackTables.ts";
import { bundleEdits } from "../src/content/bundleTables.ts";
import { profileEdits } from "../src/content/profileTables.ts";
import { shopEdits } from "../src/content/shopTables.ts";
import { NEVER, type Row, Rows, type Table } from "../src/content/tables.ts";
import { wallpaperEdits } from "../src/content/wallpaperTables.ts";
import { pathOf } from "../src/seed/collectibles.ts";
import { hasGameFiles, RetailApp } from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");
const readFile = <A, I>(path: string, schema: Schema.Codec<A, I>): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    readFileSync(join(REPOSITORY, path), "utf8"),
  );
/** The dump is the game as it was. */
const originals = (name: string) => readFile(`content/dump/tables/${name}.json`, Rows.to);

const isText = Schema.is(Schema.String);
const pathIn = (address: Schema.Json | undefined) =>
  pathOf(Schema.decodeUnknownSync(Schema.String)(address));

const NOW = Date.UTC(2026, 11, 25);
const TABLES = ["lbg", "lbs", "prd", "atp", "ats", "smp", "rcs", "spi"] as const;

/** The game's tables with everything that a publication changes in them, and the texts it adds. */
const publishedTables = (
  original: GameCatalog,
  catalog: GameCatalog,
  content: GameContent = ORIGINAL_CONTENT,
) => {
  const publication = { id: 2, content, catalog, publishedAt: NOW, songs: new Map() };
  const addressOf = (path: string) => path;
  const made = [wallpaperEdits, profileEdits, artistPackEdits, bundleEdits].map((make) =>
    make(original, publication, addressOf),
  );
  const edits = [
    ...made.flatMap((part) => part.edits),
    ...shopEdits(publication, addressOf, () => true),
  ];
  const rowsOf = (table: Table) => {
    const before = readFile(`work/catalog/${table}.json`, Rows.to);
    const after = edits
      .filter((edit) => edit.table === table)
      .reduce((rows, { edit }) => edit(rows), before);
    return { before, after };
  };
  return { rowsOf, texts: made.flatMap((part) => part.texts) };
};

/** Whether the game would sell a row at some time from now on. */
const canBeSold = ({ sellStartAt, sellEndAt }: Row) =>
  !(sellEndAt !== null && Number(sellEndAt) <= NOW) && Number(sellStartAt) < NEVER;

layer(RetailApp)("The original wallpapers, profile pictures and artist packs", (it) => {
  it.effect.skipIf(!hasGameFiles)("are all in the retail seed", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      const { wallpapers, profileSets, artistPacks, bundles } = catalog;
      assert.deepStrictEqual(bundles, []);

      assert.deepStrictEqual(
        wallpapers.map(({ code, group, small, large }) => [code, group, small, large]),
        originals("LobbyBgData").map((row) => [
          row.code,
          row.groupID,
          pathIn(row.bgImageSmall),
          pathIn(row.bgImageLarge),
        ]),
      );
      assert.strictEqual(wallpapers.length, 76);
      assert.deepStrictEqual(
        wallpapers.filter(({ access }) => access.kind === "free").map(({ code }) => code),
        Array.from({ length: 11 }, (_, index) => 1001 + index),
      );
      assert.strictEqual(wallpapers.at(-1)?.name, "[x x] 'Wanna go'");

      assert.strictEqual(profileSets.length, 90);
      assert.deepStrictEqual(
        profileSets
          .flatMap(({ code: set, group, pictures }) =>
            pictures.map(({ code, member, picture }) => [code, set, group, member, picture]),
          )
          .toSorted(([one], [other]) => Number(one) - Number(other)),
        originals("ProfileData")
          .filter(({ eventType }) => eventType !== 0)
          .map((row) => [
            row.code,
            row.eventType,
            row.groupID,
            row.artistID,
            pathIn(row.profileImage),
          ])
          .toSorted(([one], [other]) => Number(one) - Number(other)),
      );
      assert.strictEqual(profileSets.find(({ code }) => code === 25_005)?.name, "HEAT");

      assert.strictEqual(artistPacks.length, 11);
      const names = new Map(catalog.artists.map(({ code, name }) => [code, name]));
      for (const { name, artist, price, isOnSale, handwriting, voice } of artistPacks) {
        assert.strictEqual(name, `LOONA '${names.get(artist)}' ARTIST PACK`);
        assert.deepStrictEqual([price, isOnSale], [500, true]);
        assert.isTrue(handwriting.isUsed && voice.isUsed);
        for (const clip of VOICE_CLIPS) assert.match(voice.clips[clip] ?? "", /\.ogg$/, clip);
      }
      for (const { name } of [...wallpapers, ...profileSets])
        assert.notMatch(name, /Unknown|Wallpaper|Offer|^&/, name);
    }),
  );

  it.effect.skipIf(!hasGameFiles)("keep their rows as long as nobody changes anything", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      const { rowsOf, texts } = publishedTables(catalog, { ...catalog, events: [] });
      assert.deepStrictEqual(texts, []);
      for (const table of TABLES) {
        const { before, after } = rowsOf(table);
        assert.strictEqual(after.length, before.length, table);
        assert.isTrue(
          after.every((row, index) => row === before[index]),
          table,
        );
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("can all be sold, but never for real money", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      const price = { currency: "diamond", amount: 300 } as const;
      const sale = { kind: "sale", price, startsAt: null, endsAt: null } as const;
      const [first] = catalog.wallpapers;
      if (first === undefined) return yield* Effect.die("there are wallpapers");
      const { rowsOf, texts } = publishedTables(catalog, {
        ...catalog,
        wallpapers: [
          ...catalog.wallpapers.map((wallpaper) => ({ ...wallpaper, access: sale })),
          { ...first, code: FIRST_NEW_WALLPAPER, access: sale },
        ],
        artistPacks: catalog.artistPacks.map((pack) => ({ ...pack, price: 100 })),
        bundles: catalog.profileSets.map(({ code, name }, index) => ({
          code: FIRST_BUNDLE + index,
          name: { english: name, korean: null },
          text: { english: name, korean: null },
          picture: "/offer.png",
          price,
          contents: [{ kind: "profile_set", code }],
          startsAt: "2026-12-25T00:00",
          endsAt: "2027-12-25T00:00",
        })),
      });

      const offers = rowsOf("rcs");
      assert.strictEqual(offers.after.length, offers.before.length + 90);
      for (const row of offers.after)
        if (row.sku !== null || row.sellType === 2) assert.isFalse(canBeSold(row), `${row.code}`);
      for (const row of rowsOf("lbs").after) {
        assert.isNull(row.bgSku);
        assert.deepInclude(row, { paymentCategory: 9, bgPrice: 300, sellType: 0 });
      }
      for (const row of rowsOf("ats").after)
        assert.deepInclude(row, { sku: null, paymentType: 1, price: 100 });
      for (const row of rowsOf("spi").after) assert.isFalse(canBeSold(row), `${row.code}`);
      const diamonds = readFile("work/catalog/dis.json", Rows.to);
      for (const row of diamonds) assert.isFalse(canBeSold(row), `${row.code}`);

      for (const table of TABLES) {
        const { before, after } = rowsOf(table);
        const codes = after.map(({ code }) => code);
        assert.strictEqual(new Set(codes).size, codes.length, table);
        // New rows have the same types in their columns as the original ones
        for (const row of after.slice(before.length))
          for (const [column, original] of Object.entries(before[0] ?? {}))
            if (original !== null && row[column] !== undefined && row[column] !== null)
              assert.strictEqual(isText(row[column]), isText(original), `${table} ${column}`);
      }
      const known = new Set(readFile("work/catalog/lcd.json", Rows.to).map(({ code }) => code));
      assert.isTrue(texts.every(({ code }) => !known.has(code)));
      assert.strictEqual(new Set(texts.map(({ code }) => code)).size, texts.length);
    }),
  );

  it.effect.skipIf(!hasGameFiles)("have a tab for offers with only wallpapers", () =>
    Effect.gen(function* () {
      const { catalog } = yield* readCatalog();
      const offer = {
        name: { english: "Trains", korean: null },
        text: { english: "Two trains", korean: null },
        picture: "/offer.png",
        price: { currency: "rhythm_point", amount: 5_000 },
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-12-25T00:00",
      } as const;
      const wallpapers = [
        { kind: "background", code: 1012 },
        { kind: "background", code: 1013 },
      ] as const;
      const pictures = { kind: "profile_set", code: 25_005 } as const;
      const withOffers = (bundles: GameCatalog["bundles"]) =>
        publishedTables(catalog, { ...catalog, bundles });
      const tabsOf = ({ rowsOf }: ReturnType<typeof publishedTables>) =>
        rowsOf("smp").after.filter(({ tabGroup }) => tabGroup === 7);

      const set = withOffers([{ ...offer, code: FIRST_BUNDLE, contents: wallpapers }]);
      const [tab] = tabsOf(set).slice(2);
      // The section comes from its group, and what the game puts into it from its type
      assert.deepInclude(tab, { code: 7003, storeType: 1, unLock: true });
      const texts = new Map(set.texts.map(({ code, text }) => [code, text]));
      assert.strictEqual(texts.get(Number(tab?.tabName)), "Wallpaper Sets");
      assert.strictEqual(set.rowsOf("rcs").after.at(-1)?.storeMenuID, 7003);
      const listed = set.rowsOf("lbs").after.filter(({ code }) => code === 1012 || code === 1014);
      assert.deepStrictEqual(
        listed.map(({ sellName }) => texts.get(Number(sellName))),
        ["Part of a Set", undefined],
      );
      assert.include(texts.get(Number(listed[0]?.description)), "Part of 'Trains'");

      const contents = [...wallpapers, pictures];
      const mixed = withOffers([{ ...offer, code: FIRST_BUNDLE, contents }]);
      assert.strictEqual(tabsOf(mixed).length, 2);
      assert.strictEqual(mixed.rowsOf("rcs").after.at(-1)?.storeMenuID, 103);
      assert.strictEqual(tabsOf(withOffers([])).length, 2);
    }),
  );
});
