import { BunCrypto, BunServices } from "@effect/platform-bun";
import { assert, layer } from "@effect/vitest";
import { FIRST_NEW_CODE, FIRST_NEW_EDGES, SONG_CODES } from "@sslo/content/catalog";
import { FIRST_NEW_EVENT } from "@sslo/content/events";
import { GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { FIRST_NEW_MISSION } from "@sslo/content/missions";
import { EDGE_SIZES } from "@sslo/content/pictures";
import {
  FIRST_BUNDLE,
  FIRST_NEW_ARTIST_PACK,
  FIRST_NEW_WALLPAPER,
  NO_CLIPS,
} from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import {
  artistPacks,
  artists,
  bundles,
  calendarDays,
  cardDesigns,
  cardEdges,
  collectingEvents,
  contentDraft,
  contentRevisions,
  databaseSeed,
  eventMissions,
  groupMembers,
  groups,
  news,
  passLevels,
  passMissions,
  pictures,
  profilePictures,
  profileSets,
  regularMissions,
  songDetails,
  songFiles,
  songs,
  starPasses,
  themeReleases,
  themes,
  wallpapers,
} from "@sslo/database/schema";
import { anotherDatabase, DatabaseTest } from "@sslo/database/testing";
import { and, desc, eq, gt, inArray, max, sql } from "drizzle-orm";
import { Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
import { AppConfig } from "../src/AppConfig.ts";
import { readCustomSeed } from "../src/seed/customSeed.ts";
import { customCatalog, fillDatabase } from "../src/seed/fillDatabase.ts";
import { CONTENT_KINDS, CONTENT_TABLES } from "../src/seed/kinds.ts";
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
  const catalog = yield* customCatalog(content, publishedAt);
  yield* db.insert(contentRevisions).values({ content, catalog, publishedAt });
});

const pathOf = (...parts: ReadonlyArray<string>) =>
  Effect.map(AppConfig, ({ contentRoot }) => join(contentRoot, ...parts));

/** The seed before any work in the panel. Like the real one, it gives four members of ARTMS their right names. */
const writeFirstSeed = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  yield* files.makeDirectory(yield* pathOf("custom/seed"), { recursive: true });
  const write = Effect.fnUntraced(function* (name: string, content: Schema.Json) {
    yield* files.writeFileString(yield* pathOf("custom/seed", name), JSON.stringify(content));
  });
  yield* write("group_members.json", {
    added: [],
    changed: [
      { code: 24002, artist_code: 6 },
      { code: 24003, artist_code: 7 },
      { code: 24004, artist_code: 8 },
      { code: 24005, artist_code: 5 },
    ],
    removed: [],
  });
  yield* write("publication.json", {
    publishedAt: "2026-01-01T00:00:00.000Z",
    content: yield* Schema.encodeEffect(GameContent)(ORIGINAL_CONTENT),
  });
});

/** A wallpaper and a set of profile pictures for an album, an offer with both, and an artist pack with one clip. */
const addStoreItems = Effect.fnUntraced(function* (album: number, picture: string) {
  const { db } = yield* Database;
  const wallpaper = { kind: "background", code: FIRST_NEW_WALLPAPER } as const;
  yield* db.insert(wallpapers).values({
    code: wallpaper.code,
    name: "Anniversary",
    groupCode: album,
    smallPicture: yield* upload("a small wallpaper", "png"),
    largePicture: yield* upload("a large wallpaper", "png"),
    access: { kind: "reward" },
  });
  const set = { kind: "profile_set", code: FIRST_NEW_CODE } as const;
  yield* db.insert(profileSets).values({ code: set.code, name: "Anniversary", groupCode: album });
  yield* db.insert(profilePictures).values(
    [0, 1].map((position) => ({
      code: FIRST_NEW_CODE + position,
      setCode: set.code,
      memberCode: FIRST_NEW_CODE + position,
      picture,
    })),
  );
  yield* db.insert(artistPacks).values({
    code: FIRST_NEW_ARTIST_PACK,
    name: "Newcomer ARTIST PACK",
    artistCode: 1,
    price: 500,
    isOnSale: true,
    picture,
    detailPicture: picture,
    handwriting: { isUsed: false, ready: null, start: null, selectMusic: null },
    voice: { isUsed: true, clips: { ...NO_CLIPS, ready: yield* upload("a clip", "ogg") } },
  });
  yield* db.insert(bundles).values({
    name: "Anniversary Set",
    text: "All of it!",
    picture: yield* upload("an offer with everything", "png"),
    price: { currency: "diamond", amount: 500 },
    contents: [wallpaper, set],
    startsAt: "2026-06-01T14:00",
    endsAt: "2026-06-15T14:00",
  });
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
  const [candles] = yield* db
    .update(collectingEvents)
    .set({ normalPrice: 60 })
    .where(eq(collectingEvents.code, 2))
    .returning();
  if (candles === undefined) return yield* Effect.die("the original game has candles");
  yield* db.insert(collectingEvents).values({
    ...candles,
    code: FIRST_NEW_EVENT,
    name: "Moon Collecting",
    itemPicture: yield* upload("a moon", "png"),
  });
  // One more mission in the middle of an original event, whose bonus is the last one
  const [bonus] = yield* db
    .update(eventMissions)
    .set({ position: 4 })
    .where(eq(eventMissions.code, 52))
    .returning();
  if (bonus === undefined) return yield* Effect.die("the original game has a mission event");
  yield* db.insert(eventMissions).values({
    ...bonus,
    code: FIRST_NEW_MISSION,
    position: 3,
    goal: {
      kind: "cards",
      cards: { kind: "group", group: 1001, member: 2 },
      grade: 2,
      isPrism: false,
      includesUpgrades: true,
      isDistinct: false,
      count: 1,
    },
    link: { kind: "shop", tab: "card_packs" },
  });
  // A star pass that is made from the original one, whose first level gives more now
  const [christmas] = yield* db.select().from(starPasses);
  const [first] = yield* db
    .update(passLevels)
    .set({ free: { kind: "currency", currency: "diamond", quantity: 50 } })
    .where(and(eq(passLevels.passCode, 1), eq(passLevels.level, 1)))
    .returning();
  const [monday] = yield* db.select().from(passMissions).where(eq(passMissions.code, 63));
  if (christmas === undefined || first === undefined || monday === undefined)
    return yield* Effect.die("the original game has a star pass");
  const pass = { passCode: FIRST_NEW_EVENT };
  yield* db.insert(starPasses).values({
    ...christmas,
    code: FIRST_NEW_EVENT,
    name: "Anniversary Star Pass",
    shopPicture: yield* upload("an offer", "png"),
  });
  yield* db.insert(passLevels).values([
    { ...first, ...pass },
    { ...first, ...pass, level: 2, free: null, preview: yield* upload("a card", "png") },
  ]);
  yield* db.insert(passMissions).values({ ...monday, ...pass, code: FIRST_NEW_MISSION });
  yield* db.update(regularMissions).set({ use: "pool" }).where(eq(regularMissions.code, 3));
  // An original calendar that gives more now, and a banner for a run of it
  yield* db
    .update(calendarDays)
    .set({ gifts: [{ kind: "currency", currency: "diamond", quantity: 100 }] })
    .where(eq(calendarDays.day, 2));
  yield* db.insert(news).values({
    position: 0,
    name: "Attendance",
    picture: yield* upload("a banner in the lobby", "png"),
    language: "all",
    link: { kind: "event", run: 4 },
  });
  yield* addStoreItems(album, picture);
  yield* db.update(contentDraft).set({
    content: {
      ...ORIGINAL_CONTENT,
      missionPool: { daily: 1, weekly: 0 },
      events: [
        {
          id: 2,
          kind: "missions",
          event: 3,
          startsAt: "2026-06-01T14:00",
          endsAt: "2026-06-15T14:00",
        },
        {
          id: 1,
          kind: "collecting",
          event: FIRST_NEW_EVENT,
          startsAt: "2026-06-01T14:00",
          endsAt: "2026-06-15T14:00",
        },
        {
          id: 3,
          kind: "star_pass",
          event: FIRST_NEW_EVENT,
          startsAt: "2026-06-01T14:00",
          endsAt: "2026-06-15T14:00",
        },
        {
          id: 4,
          kind: "calendar",
          event: 1,
          startsAt: "2026-06-01T14:00",
          endsAt: "2026-06-15T14:00",
        },
      ],
      lastEventId: 4,
      welcome: { ...ORIGINAL_CONTENT.welcome, isOn: true, lasts: 30 },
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
    // The ones in between are not in the seeds, so the last one can have another number
    publications: [revisions[0], revisions.at(-1)].map(
      (revision) => revision && { ...revision, id: undefined, publishedBy: undefined },
    ),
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
    yield* writeFirstSeed;
    yield* fillDatabase("custom");
    yield* useThePanel;
    yield* saveSeed(anotherDatabase());
  }),
).pipe(
  Layer.provideMerge(GameFiles.layer),
  Layer.provideMerge(Layer.mergeAll(DatabaseTest, BunCrypto.layer, BunServices.layer)),
);

layer(Seeds)("The seeds", (it) => {
  it.effect("give a new database everything the panel had, with the same numbers", () =>
    Effect.gen(function* () {
      const expected = yield* contentNow;
      const actual = yield* inNewDatabase(Effect.andThen(fillDatabase("custom"), contentNow));
      assert.deepStrictEqual(actual, expected);
      const {
        wallpapers: all,
        bundles: offers,
        news: banners,
      } = actual.publications[1]?.catalog ?? {};
      assert.deepStrictEqual(
        banners?.map(({ name }) => name),
        ["Attendance"],
      );
      assert.strictEqual(all?.at(-1)?.code, FIRST_NEW_WALLPAPER);
      assert.deepStrictEqual(
        offers?.map(({ code }) => code),
        [FIRST_BUNDLE],
      );
    }),
  );

  it.effect("only have the original game if that is all somebody wants", () =>
    Effect.gen(function* () {
      const retail = yield* inNewDatabase(Effect.andThen(fillDatabase("retail"), contentNow));
      const [original] = (yield* contentNow).publications;
      assert.deepStrictEqual(retail.publications, [original, original]);
      assert.isUndefined(retail.draft);
      assert.isEmpty(retail.pictures);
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

  it.effect("are chosen once, and never by accident", () =>
    inNewDatabase(
      Effect.gen(function* () {
        const { db } = yield* Database;
        const { message } = yield* Effect.flip(fillDatabase());
        assert.include(message, "--seed custom");
        assert.include(message, "--seed retail");
        assert.strictEqual(yield* db.$count(databaseSeed), 0);
        assert.strictEqual(yield* db.$count(artists), 0);

        yield* fillDatabase("retail");
        const before = yield* contentNow;
        const refusal = yield* Effect.flip(fillDatabase("custom"));
        assert.include(refusal.message, "filled from the retail seed, and that cannot change");
        for (const choice of ["retail", undefined] as const)
          assert.deepStrictEqual(yield* fillDatabase(choice), { seed: "retail", added: [] });
        assert.deepStrictEqual(yield* contentNow, before);
      }),
    ),
  );

  for (const seed of ["retail", "custom"] as const) {
    it.effect(`leave a kind that came later as in the original game, after the ${seed} seed`, () =>
      Effect.gen(function* () {
        const original = yield* inNewDatabase(Effect.andThen(fillDatabase("retail"), contentNow));
        yield* inNewDatabase(
          Effect.gen(function* () {
            const { db } = yield* Database;
            yield* fillDatabase(seed);
            const before = yield* contentNow;
            yield* Effect.forEach(CONTENT_TABLES.toReversed(), (table) => db.delete(table));
            assert.deepStrictEqual(yield* fillDatabase(), {
              seed,
              added: CONTENT_KINDS.map(({ name }) => name),
            });
            // Nothing was published by that, and nothing we made waits in the draft
            assert.deepStrictEqual(yield* contentNow, { ...before, rows: original.rows });
          }),
        );
      }),
    );
  }

  it.effect("are recognised in databases from before they were written down", () =>
    Effect.gen(function* () {
      /** Fills a database, forgets the seed like an old one, does some work in the panel, and looks at it again. */
      const afterwards = <A, E, R>(seed: "retail" | "custom", work: Effect.Effect<A, E, R>) =>
        inNewDatabase(
          Effect.gen(function* () {
            const { db } = yield* Database;
            yield* fillDatabase(seed);
            yield* db.delete(databaseSeed);
            yield* work;
            const { seed: found } = yield* fillDatabase();
            assert.deepStrictEqual(yield* db.select().from(databaseSeed), [{ id: 1, seed: found }]);
            return found;
          }),
        );
      const changePrice = Effect.gen(function* () {
        const { db } = yield* Database;
        const content = {
          ...ORIGINAL_CONTENT,
          products: [{ kind: "card_pack", code: 0, price: 1, isOnSale: true }],
        } satisfies GameContent;
        yield* db.insert(contentDraft).values({ content });
        yield* publish(PUBLISHED);
      });
      /** Most of what the panel can do to an original group: other names, another order and a new member. */
      const changeGroup = Effect.gen(function* () {
        const { db } = yield* Database;
        yield* db.update(groups).set({ name: "Renamed" }).where(eq(groups.code, 24001));
        yield* db.update(artists).set({ name: "Renamed" });
        yield* db.update(groupMembers).set({ position: sql`4 - ${groupMembers.position}` });
        const [member] = yield* db.select().from(groupMembers).limit(1);
        if (member === undefined) return yield* Effect.die("there are members");
        yield* db
          .insert(groupMembers)
          .values({ ...member, code: FIRST_NEW_CODE, groupCode: 24001, artistCode: 4 });
        yield* publish(PUBLISHED);
      });
      const unpublish = Effect.gen(function* () {
        const { db } = yield* Database;
        yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
        yield* db.delete(contentDraft);
      });

      assert.strictEqual(yield* afterwards("retail", Effect.void), "retail");
      assert.strictEqual(yield* afterwards("retail", changePrice), "retail");
      assert.strictEqual(yield* afterwards("retail", changeGroup), "retail");
      assert.strictEqual(yield* afterwards("custom", Effect.void), "custom");
      assert.strictEqual(yield* afterwards("custom", unpublish), "custom");
    }),
  );

  it.effect("are not saved from a database with only the original game", () =>
    inNewDatabase(
      Effect.gen(function* () {
        yield* fillDatabase("retail");
        yield* addAlbum("Second", new Date("2026-06-01"));
        const { message } = yield* Effect.flip(saveSeed(anotherDatabase()));
        assert.include(message, "only started with the original game");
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
