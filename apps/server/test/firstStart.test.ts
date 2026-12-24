import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import type { GameCatalog } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { artists, contentRevisions, groups } from "@sslo/database/schema";
import { DatabaseTest } from "@sslo/database/testing";
import { eq } from "drizzle-orm";
import { Effect, Layer } from "effect";
import { Catalog } from "../src/catalog/Catalog.ts";
import { Content } from "../src/http/Content.ts";
import { fillDatabase } from "../src/seed/fillDatabase.ts";
import { CatalogTest } from "./CatalogTest.ts";
import { GameFiles, GROUPS, HEAT, RELEASED, RULES, TABLES } from "./GameFiles.ts";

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
      yield* Effect.exit(fillDatabase("retail"));
      assert.strictEqual(yield* db.$count(artists), 0);
      yield* write("catalog/cdd", TABLES.cdd);
    }),
  );

  it.effect("publishes the original game as it was", () =>
    Effect.gen(function* () {
      yield* fillDatabase("retail");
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

  it.effect("happens only once, so it never undoes what the admin panel changed", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      yield* db.update(groups).set({ name: "Renamed" }).where(eq(groups.code, 1001));
      const before = yield* readCatalog();
      yield* fillDatabase("retail");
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
