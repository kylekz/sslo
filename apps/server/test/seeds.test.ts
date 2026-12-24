import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { FIRST_NEW_CODE, FIRST_NEW_EDGES, SONG_CODES } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { EDGE_SIZES } from "@sslo/content/pictures";
import { Database } from "@sslo/database/Database";
import {
  artists,
  cardDesigns,
  cardEdges,
  contentDraft,
  contentRevisions,
  groupMembers,
  groups,
  pictures,
  songDetails,
  songFiles,
  songs,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import { anotherDatabase, DatabaseTest } from "@sslo/database/testing";
import { and, desc, eq, inArray, max } from "drizzle-orm";
import { Effect, FileSystem, Layer } from "effect";
import { join } from "node:path";
import { AppConfig } from "../src/AppConfig.ts";
import { readCustomSeed } from "../src/seed/customSeed.ts";
import { customCatalog, fillDatabase } from "../src/seed/fillDatabase.ts";
import { CONTENT_TABLES } from "../src/seed/kinds.ts";
import { readRows } from "../src/seed/rows.ts";
import { saveSeed } from "../src/seed/saveSeed.ts";
import { BLUE_BLOOD, GameFiles } from "./GameFiles.ts";

const PUBLISHED = new Date("2026-05-31T00:00:00Z");

const sha256 = (...parts: ReadonlyArray<string>) =>
  new Bun.CryptoHasher("sha256").update(parts.join("")).digest("hex");

/** Uploads something the way the panel does, and returns its path. */
const upload = Effect.fnUntraced(function* (content: string, ending: "png" | "ogg" | "seq") {
  const { db } = yield* Database;
  const name = sha256(content);
  yield* ending === "png"
    ? db.insert(pictures).values({ name, png: Buffer.from(content) })
    : db.insert(songFiles).values({ name: `${name}.${ending}`, content: Buffer.from(content) });
  return `/custom/${name}.${ending}`;
});

const uploadEdge = Effect.fnUntraced(function* (content: string) {
  const { db } = yield* Database;
  const parts = EDGE_SIZES.map((size) => ({ size, content: `${content} ${size}` }));
  const name = sha256(...parts.map((part) => part.content));
  yield* db
    .insert(pictures)
    .values(
      parts.map((part) => ({ name: `${name}_${part.size}`, png: Buffer.from(part.content) })),
    );
  return `/custom/${name}.png`;
});

const publish = Effect.fnUntraced(function* (publishedAt: Date) {
  const { db } = yield* Database;
  const [draft] = yield* db.select().from(contentDraft);
  const content = draft?.content ?? ORIGINAL_CONTENT;
  const catalog = yield* customCatalog(publishedAt);
  yield* db.insert(contentRevisions).values({ content, catalog, publishedAt });
});

/**
 * What an admin does in the panel: a theme moves to a new album with fewer artists, the album gets a song and a theme
 * with a border, an artist joins, and another theme is not finished yet.
 */
const useThePanel = Effect.gen(function* () {
  const { db } = yield* Database;
  const [heejin] = yield* db.select().from(artists).where(eq(artists.name, "HeeJin"));
  if (heejin === undefined) return yield* Effect.die("the original game has HeeJin");
  const { code: _, ...face } = heejin;
  yield* db.update(artists).set({ birthday: "1999-10-20" }).where(eq(artists.name, "Chuu"));
  yield* db.insert(artists).values({ ...face, name: "Newcomer" });

  const album = FIRST_NEW_CODE;
  const picture = yield* upload("an emblem", "png");
  yield* db.insert(groups).values({
    code: album,
    name: "Hyper-Ego",
    emblem: picture,
    cover: picture,
    background: yield* upload("a background", "png"),
    albumPicture: yield* upload("an album", "png"),
    albumColour: "#c7a196",
    albumTextColour: "#222222",
  });
  const inTheme = eq(cardDesigns.themeCode, BLUE_BLOOD);
  const cards = yield* db.select().from(cardDesigns).where(inTheme).orderBy(cardDesigns.code);
  yield* db.insert(groupMembers).values(
    cards.slice(0, 3).map((_card, position) => ({
      code: FIRST_NEW_CODE + position,
      groupCode: album,
      artistCode: position + 1,
      position,
      lettering: face.lettering,
      portrait: face.portrait,
      smallPlaceholder: picture,
      largePlaceholder: picture,
    })),
  );
  for (const [position, { code }] of cards.slice(0, 3).entries()) {
    yield* db
      .update(cardDesigns)
      .set({ memberCode: FIRST_NEW_CODE + position })
      .where(eq(cardDesigns.code, code));
  }
  yield* db.delete(cardDesigns).where(
    and(
      inTheme,
      inArray(
        cardDesigns.code,
        cards.slice(3).map(({ code }) => code),
      ),
    ),
  );
  yield* db.update(themes).set({ groupCode: album }).where(eq(themes.code, BLUE_BLOOD));

  const edge = yield* uploadEdge("a border");
  yield* db.insert(cardEdges).values({
    code: FIRST_NEW_EDGES,
    name: "Blue",
    gradeC: edge,
    gradeB: edge,
    gradeA: edge,
    gradeS: edge,
    gradeR: yield* uploadEdge("a golden border"),
  });
  for (const [code, name, isReleased] of [
    [FIRST_NEW_CODE, "Pixel Memory", true],
    [FIRST_NEW_CODE + 1, "Not finished", false],
  ] as const) {
    yield* db.insert(themeReleases).values({
      id: code,
      isLimited: false,
      isReleased,
      releasedAt: isReleased ? PUBLISHED : null,
      createdAt: new Date("2026-05-01T12:34:56.789Z"),
    });
    yield* db.insert(themes).values({
      code,
      releaseId: code,
      name,
      groupCode: album,
      edgesCode: FIRST_NEW_EDGES,
      smallName: picture,
      largeName: picture,
    });
  }
  yield* db.insert(cardDesigns).values({
    code: FIRST_NEW_CODE,
    themeCode: FIRST_NEW_CODE,
    memberCode: FIRST_NEW_CODE,
    isPrism: false,
    smallPicture: yield* upload("a small card", "png"),
    largePicture: yield* upload("a large card", "png"),
  });
  yield* db
    .insert(songs)
    .values({ code: SONG_CODES.first, name: "Pixel Memory!", groupCode: album });
  yield* db.insert(songDetails).values({
    songCode: SONG_CODES.first,
    trackNumber: 6,
    releasedOn: "2026-08-07",
    genre: 0,
    audio: yield* upload("the song", "ogg"),
    preview: yield* upload("its chorus", "ogg"),
    easy: yield* upload("few notes", "seq"),
    normal: yield* upload("some notes", "seq"),
    hard: yield* upload("many notes", "seq"),
    seconds: 75.25556144067797,
    easyNotes: 1,
    normalNotes: 2,
    hardNotes: 3,
  });
  yield* db.insert(contentDraft).values({
    content: {
      ...ORIGINAL_CONTENT,
      songRewards: { diamonds: 5, songsPerDay: 10, threeStarBonus: 10 },
    },
  });
  yield* publish(PUBLISHED);
});

/** Everything the seeds decide, but not when a file was uploaded or who published something. */
const contentNow = Effect.gen(function* () {
  const { db } = yield* Database;
  const revisions = yield* db.select().from(contentRevisions).orderBy(contentRevisions.id);
  return {
    rows: yield* Effect.forEach(CONTENT_TABLES, readRows),
    revisions: revisions.map(({ publishedBy: _, ...revision }) => revision),
    draft: (yield* db.select({ content: contentDraft.content }).from(contentDraft))[0],
    pictures: yield* db
      .select({ name: pictures.name, png: pictures.png })
      .from(pictures)
      .orderBy(pictures.name),
    songFiles: yield* db
      .select({ name: songFiles.name, content: songFiles.content })
      .from(songFiles)
      .orderBy(songFiles.name),
  };
});

const inNewDatabase = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Database.migrate.pipe(Effect.andThen(effect), Effect.provide(anotherDatabase()));

/** Another album, the way the panel numbers it: always one more than the highest number there is. */
const addAlbum = Effect.fnUntraced(function* (name: string, publishedAt: Date) {
  const { db } = yield* Database;
  const [last] = yield* db.select().from(groups).orderBy(desc(groups.code)).limit(1);
  const [member] = yield* db.select().from(groupMembers).orderBy(desc(groupMembers.code)).limit(1);
  if (last === undefined || member === undefined) return yield* Effect.die("there is an album");
  const code = last.code + 1;
  const emblem = yield* upload(`the emblem of ${name}`, "png");
  yield* db.insert(groups).values({ ...last, code, name, emblem });
  yield* db
    .insert(groupMembers)
    .values([1, 2, 3].map((one) => ({ ...member, code: member.code + one, groupCode: code })));
  yield* publish(publishedAt);
  return code;
});

const Seeds = Layer.effectDiscard(
  Effect.gen(function* () {
    yield* Database.migrate;
    yield* fillDatabase("retail");
    yield* useThePanel;
    yield* saveSeed(anotherDatabase());
  }),
).pipe(
  Layer.provideMerge(GameFiles.layer),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

const pathOf = (...parts: ReadonlyArray<string>) =>
  Effect.map(AppConfig, ({ contentRoot }) => join(contentRoot, ...parts));

layer(Seeds)("The seeds", (it) => {
  it.effect("give a new database everything the panel had, with the same numbers", () =>
    Effect.gen(function* () {
      const expected = yield* contentNow;
      assert.strictEqual(expected.revisions.length, 2);
      const actual = yield* inNewDatabase(Effect.andThen(fillDatabase("custom"), contentNow));
      assert.deepStrictEqual(actual, expected);
    }),
  );

  it.effect("only have the original game if that is all somebody wants", () =>
    Effect.gen(function* () {
      const {
        revisions,
        draft,
        pictures: uploaded,
      } = yield* inNewDatabase(Effect.andThen(fillDatabase("retail"), contentNow));
      assert.deepStrictEqual(revisions, (yield* contentNow).revisions.slice(0, 1));
      assert.isUndefined(draft);
      assert.isEmpty(uploaded);
    }),
  );

  it.effect("let the panel go on with the next numbers, even after a first try that failed", () =>
    inNewDatabase(
      Effect.gen(function* () {
        const { db } = yield* Database;
        const files = yield* FileSystem.FileSystem;
        const publication = yield* pathOf("custom/seed/publication.json");
        const text = yield* files.readFileString(publication);
        yield* files.remove(publication);
        yield* Effect.flip(fillDatabase("custom"));
        yield* files.writeFileString(publication, text);

        yield* fillDatabase("custom");
        const [last] = yield* db.select({ code: max(artists.code) }).from(artists);
        const face = { lettering: "", portrait: "", smallPlaceholder: "", largePlaceholder: "" };
        const [next] = yield* db
          .insert(artists)
          .values({ name: "Next", ...face })
          .returning();
        assert.strictEqual(next?.code, (last?.code ?? 0) + 1);
        const revisions = yield* db.select({ id: contentRevisions.id }).from(contentRevisions);
        assert.deepStrictEqual(revisions, [{ id: 1 }, { id: 2 }]);
      }),
    ),
  );

  it.effect("say in words what a row is, because numbers alone cannot be reviewed", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const cards = yield* files.readFileString(yield* pathOf("custom/seed/card_designs.json"));
      assert.include(cards, `"//": "Pixel Memory, Hyper-Ego, `);
      assert.include(cards, `"code": ${FIRST_NEW_CODE}`);
    }),
  );

  it.effect("have the beatmaps as they are now, which may have been corrected in the panel", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const files = yield* FileSystem.FileSystem;
      const hard = yield* upload("corrected notes", "seq");
      yield* db.update(songDetails).set({ hard });
      yield* publish(PUBLISHED);
      yield* saveSeed(anotherDatabase());
      assert.sameMembers(
        yield* files.readDirectory(yield* pathOf("custom/seed/beatmaps")),
        ["few notes", "some notes", "corrected notes"].map((notes) => `${sha256(notes)}.seq`),
      );
    }),
  );

  it.effect("are not saved from a panel with changes that are not live", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      const isTheAlbum = eq(groups.code, FIRST_NEW_CODE);
      yield* db.update(groups).set({ name: "Renamed" }).where(isTheAlbum);
      const error = yield* Effect.flip(saveSeed(anotherDatabase()));
      assert.include(error.message, `group_changed {"name":"Renamed"}`);
      yield* db.update(groups).set({ name: "Hyper-Ego" }).where(isTheAlbum);
    }),
  );

  it.effect("add nothing if a file is missing or damaged, and name it", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const song = yield* pathOf("content/seed", `${sha256("the song")}.ogg`);
      const failure = inNewDatabase(
        Effect.gen(function* () {
          const { db } = yield* Database;
          const { message } = yield* Effect.flip(fillDatabase("custom"));
          assert.strictEqual(yield* db.$count(artists), 0);
          return message;
        }),
      );
      yield* files.writeFileString(song, "another song");
      assert.include(yield* failure, `${song} is damaged`);
      yield* files.remove(song);
      assert.include(yield* failure, `${song} is missing`);
      yield* files.writeFileString(song, "the song");
    }),
  );

  it.effect("never change a database that has content", () =>
    inNewDatabase(
      Effect.gen(function* () {
        yield* fillDatabase("retail");
        const before = yield* contentNow;
        assert.isFalse(yield* fillDatabase("custom"));
        assert.deepStrictEqual(yield* contentNow, before);
      }),
    ),
  );

  it.effect("fill the tables of a kind that came later, without publishing it", () =>
    inNewDatabase(
      Effect.gen(function* () {
        const { db } = yield* Database;
        yield* fillDatabase("custom");
        const before = yield* contentNow;
        yield* Effect.forEach(CONTENT_TABLES.toReversed(), (table) => db.delete(table));
        assert.isTrue(yield* fillDatabase("custom"));
        assert.deepStrictEqual(yield* contentNow, before);
      }),
    ),
  );

  it.effect("take on more albums, whatever comes first, and never change a number they have", () =>
    Effect.gen(function* () {
      const before = yield* readCustomSeed;
      const other = yield* Layer.build(anotherDatabase());
      // Somebody else starts with the same seed, and is slower
      yield* Database.migrate.pipe(Effect.andThen(fillDatabase("custom")), Effect.provide(other));

      const add = (name: string, day: string) =>
        inNewDatabase(
          Effect.gen(function* () {
            yield* fillDatabase("custom");
            const code = yield* addAlbum(name, new Date(day));
            yield* saveSeed(anotherDatabase());
            return code;
          }),
        );
      assert.strictEqual(yield* add("Second", "2026-06-01"), FIRST_NEW_CODE + 1);

      const slower = Effect.gen(function* () {
        // It would get the number of the second album
        assert.strictEqual(yield* addAlbum("Third", new Date("2026-06-02")), FIRST_NEW_CODE + 1);
        return yield* Effect.flip(saveSeed(anotherDatabase()));
      }).pipe(Effect.provide(other));
      assert.include((yield* slower).message, "was not filled from custom/seed as it is now");
      assert.strictEqual(yield* add("Third", "2026-06-02"), FIRST_NEW_CODE + 2);

      const after = yield* readCustomSeed;
      for (const [table, { added, changed, removed }] of before.changes) {
        const now = after.changes.get(table);
        assert.deepStrictEqual(now?.added.slice(0, added.length), added, table);
        assert.deepStrictEqual(
          { changed: now?.changed, removed: now?.removed },
          { changed, removed },
        );
      }
      assert.deepStrictEqual(
        after.changes.get("groups")?.added.map(({ code, name }) => [code, name]),
        [
          [FIRST_NEW_CODE, "Hyper-Ego"],
          [FIRST_NEW_CODE + 1, "Second"],
          [FIRST_NEW_CODE + 2, "Third"],
        ],
      );
    }),
  );
});
