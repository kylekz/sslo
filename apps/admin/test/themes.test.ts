import { ContentEditor } from "@/lib/server/contentEditor.server";
import { EdgeLibrary } from "@/lib/server/edgeLibrary.server";
import { GroupLibrary } from "@/lib/server/groupLibrary.server";
import { type EdgePictures, Pictures } from "@/lib/server/pictures.server";
import type { Refused } from "@/lib/server/refused.server";
import { ThemeLibrary } from "@/lib/server/themeLibrary.server";
import { assert, layer } from "@effect/vitest";
import type { Admin } from "@sslo/auth/AdminSessions";
import { Database } from "@sslo/database/Database";
import {
  cardBook,
  cardDesigns,
  cards,
  contentRevisions,
  groupMembers,
  mail,
  pictures,
} from "@sslo/database/schema";
import { and, asc, desc, eq } from "drizzle-orm";
import { Effect } from "effect";
import {
  addAdmin,
  addPlayer,
  CHUU,
  errorOf,
  HEEJIN,
  HI_HIGH,
  LIMITED,
  PLUS,
  png,
  TestPanel,
} from "./TestPanel.ts";

const look = (name: string, edges = 0, group = PLUS) => ({
  name,
  group,
  edges,
  smallName: png("smallName", 1),
  largeName: png("largeName", 1),
});

const picture = (content: number) => ({
  small: png("smallCard", content),
  large: png("largeCard", content),
});

/** A photo with the prism card the browser drew from it, or a picture for the prism card alone. */
const card = (theme: number, member: number, isPrism: boolean, content: number) => ({
  theme,
  member,
  normal: isPrism ? undefined : picture(content),
  prism: picture(isPrism ? content : content + 100),
});

const edge = (content: number): EdgePictures => ({
  Large: png("largeEdge", content),
  Small: png("smallEdge", content),
  Collection: png("smallEdge", content + 1),
});

const band = (artists: ReadonlyArray<number>) => ({ kind: "group", artists }) as const;

const soloLettering = (content: number) => ({
  Vocal: png("lettering", content),
  Dance: png("lettering", content + 1),
  Rhythm: png("lettering", content + 2),
});

/** What the members of a group look like in the draft, without what is their own in each group. */
const placesIn = Effect.fnUntraced(function* (group: number) {
  const { db } = yield* Database;
  const places = yield* db
    .select()
    .from(groupMembers)
    .where(eq(groupMembers.groupCode, group))
    .orderBy(asc(groupMembers.position));
  return places.map(({ code: _, groupCode: __, ...place }) => place);
});

const HYUNJIN = HEEJIN + 1;
const week = { startsOn: "2026-12-28", endsOn: "2027-01-04" };

const reasonOf = <A, R>(change: Effect.Effect<A, Refused, R>) =>
  Effect.map(Effect.flip(change), ({ reason }) => reason);

const publish = Effect.fnUntraced(function* (admin: Admin) {
  const editor = yield* ContentEditor;
  const { version } = yield* editor.read();
  yield* editor.publish(admin, version);
  const { db } = yield* Database;
  const [revision] = yield* db
    .select()
    .from(contentRevisions)
    .orderBy(desc(contentRevisions.id))
    .limit(1);
  return revision ?? (yield* Effect.die("nothing was published"));
});

const changesNow = Effect.flatMap(ContentEditor, (editor) =>
  Effect.map(editor.read(), ({ changes }) =>
    changes.filter(({ kind }) => kind !== "song_rewards").map(({ kind }) => kind),
  ),
);

layer(TestPanel)("Themes", (it) => {
  it.effect("give a member both cards, and let the prism one have its own picture", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const { db } = yield* Database;
      const admin = yield* addAdmin("Mina");
      const code = yield* library.create(admin, true, look("Orbit"));
      const largePictures = Effect.map(
        db
          .select()
          .from(cardDesigns)
          .where(eq(cardDesigns.themeCode, code))
          .orderBy(asc(cardDesigns.code)),
        (rows) => rows.map(({ largePicture }) => largePicture),
      );

      yield* library.putCard(card(code, HYUNJIN, false, 1));
      const [normal, drawn] = yield* largePictures;
      yield* library.putCard(card(code, HYUNJIN, false, 5));
      const [other, redrawn] = yield* largePictures;
      assert.strictEqual(new Set([normal, drawn, other, redrawn]).size, 4);

      yield* library.putCard(card(code, HYUNJIN, true, 2));
      const [stillOther, ownPrism] = yield* largePictures;
      assert.strictEqual(stillOther, other);
      assert.notStrictEqual(ownPrism, redrawn);

      yield* library.putCard(card(code, HYUNJIN, false, 3));
      const [newNormal, samePrism] = yield* largePictures;
      assert.notStrictEqual(newNormal, other);
      assert.strictEqual(samePrism, ownPrism);

      yield* library.undoCards(code, HYUNJIN);
      assert.deepStrictEqual(yield* largePictures, []);
    }),
  );

  it.effect("refuse pictures that could crash the game", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const admin = yield* addAdmin("Theo");
      const code = yield* library.create(admin, true, look("Sizes"));
      const wrong = card(code, HEEJIN, false, 1);
      const refused = [
        png("largeCard", 1, { width: 227, height: 318 }),
        new Uint8Array(500),
        new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
      ].map((large) => ({ ...wrong, prism: { ...picture(1), large } }));
      for (const upload of refused)
        assert.strictEqual(yield* reasonOf(library.putCard(upload)), "unusable_picture");
      const { db } = yield* Database;
      assert.strictEqual(yield* db.$count(cardDesigns, eq(cardDesigns.themeCode, code)), 0);
    }),
  );

  it.effect("only reach players after they were released, and cannot be deleted then", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Kai");
      const code = yield* library.create(admin, true, look("Final"));

      assert.strictEqual(yield* reasonOf(library.setReleased(admin, code, true)), "no_cards");
      assert.strictEqual(
        yield* errorOf(editor.addTheme(admin, { release: code, ...week })),
        "ThemeNotReady",
      );
      yield* library.putCard(card(code, HEEJIN, false, 1));
      assert.deepStrictEqual(yield* changesNow, []);
      yield* editor.addTheme(admin, { release: code, ...week });
      assert.deepStrictEqual(yield* changesNow, ["scheduled", "theme_added"]);
      assert.strictEqual(yield* reasonOf(library.remove(admin, code)), "is_scheduled");
      assert.strictEqual(yield* reasonOf(library.setReleased(admin, code, false)), "is_scheduled");

      // The shop still needs its pictures
      assert.strictEqual(yield* errorOf(publish(admin)), "ThemeNotReady");
      const pack = png("shopPack", 1);
      yield* library.putShopPictures(code, {
        ten: pack,
        one: pack,
        backdrop: png("shopBackdrop", 1),
      });
      yield* publish(admin);
      assert.strictEqual((yield* library.find(code))?.status, "live");
      assert.strictEqual(yield* reasonOf(library.remove(admin, code)), "is_live");
      assert.strictEqual(yield* reasonOf(library.setReleased(admin, code, false)), "is_live");
    }),
  );

  it.effect("of the original game can get other pictures, and get the old ones back", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const admin = yield* addAdmin("Lee");
      const [theme = 0] = LIMITED;
      const stateOf = Effect.map(library.find(theme), (found) => {
        const [heejin] = found?.members ?? [];
        return heejin?.normal?.state;
      });
      assert.strictEqual(yield* stateOf, "live");
      yield* library.putCard(card(theme, HEEJIN, false, 9));
      assert.strictEqual(yield* stateOf, "changed");
      assert.deepStrictEqual(yield* changesNow, ["cards_added", "cards_changed"]);
      yield* library.undoCards(theme, HEEJIN);
      assert.strictEqual(yield* stateOf, "live");
      assert.deepStrictEqual(yield* changesNow, []);

      yield* library.change(admin, theme, look(`Theme ${theme}`));
      assert.deepStrictEqual(yield* changesNow, []);
      yield* library.change(admin, theme, look("Another name"));
      assert.deepStrictEqual(yield* changesNow, ["theme_changed"]);
      yield* publish(admin);
      assert.deepStrictEqual(yield* changesNow, []);
    }),
  );

  it.effect("keep their lettering with the same name, unless somebody replaces it", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const admin = yield* addAdmin("Lena");
      const namesOf = Effect.map(library.find(HI_HIGH), (theme) => [
        theme?.smallName,
        theme?.largeName,
      ]);
      const [small, large] = yield* namesOf;
      const name = (yield* library.find(HI_HIGH))?.name ?? "";
      yield* library.change(admin, HI_HIGH, look(name));
      assert.deepStrictEqual(yield* namesOf, [small, large]);

      yield* library.putLettering(admin, HI_HIGH, { smallName: png("smallName", 1) });
      const [newSmall, sameLarge] = yield* namesOf;
      assert.notStrictEqual(newSmall, small);
      assert.strictEqual(sameLarge, large);
      assert.include(yield* changesNow, "theme_changed");
    }),
  );

  it.effect("get different numbers from two admins, and store the same picture once", () =>
    Effect.gen(function* () {
      const library = yield* ThemeLibrary;
      const { db } = yield* Database;
      const admin = yield* addAdmin("Two");
      const codes = yield* Effect.all(
        ["A", "B", "C"].map((name) => library.create(admin, false, look(name))),
        { concurrency: "unbounded" },
      );
      assert.strictEqual(new Set(codes).size, 3);
      const before = yield* db.$count(pictures);
      yield* library.create(admin, false, look("D"));
      assert.strictEqual(yield* db.$count(pictures), before);
    }),
  );
});

layer(TestPanel)("Groups", (it) => {
  it.effect("get a new member with the first regular card, which every player receives", () =>
    Effect.gen(function* () {
      const groups = yield* GroupLibrary;
      const library = yield* ThemeLibrary;
      const editor = yield* ContentEditor;
      const { db } = yield* Database;
      const admin = yield* addAdmin("Mina");
      const player = yield* addPlayer("Orbit");
      yield* addPlayer(null);

      yield* groups.addMember(admin, PLUS, CHUU, 2);
      const names = Effect.map(groups.find(PLUS), (group) =>
        group?.members.map(({ name }) => name),
      );
      assert.deepStrictEqual(yield* names, ["HeeJin", "HyunJin", "Chuu", "HaSeul"]);
      const member = (yield* groups.find(PLUS))?.members[2]?.code ?? 0;
      const [limited = 0] = LIMITED;
      yield* library.putCard(card(limited, member, false, 1));
      assert.deepStrictEqual((yield* editor.read()).waiting, [
        { kind: "members", group: "[+ +]", membersWithoutCard: ["Chuu"] },
      ]);
      assert.deepStrictEqual(yield* changesNow, []);

      yield* library.putCard(card(HI_HIGH, member, false, 1));
      assert.deepStrictEqual(yield* changesNow, ["members_added", "cards_added", "cards_added"]);
      const { id, catalog } = yield* publish(admin);
      assert.deepStrictEqual(
        catalog.groups[0]?.members.map(({ artist }) => artist),
        [1, 2, CHUU, 3],
      );
      const messages = yield* db.select().from(mail);
      assert.strictEqual(messages.length, 1);
      const regularCard = catalog.releases
        .flatMap(({ themes }) => themes)
        .find(({ code }) => code === HI_HIGH)
        ?.cards.find((row) => row.member === member);
      assert.deepInclude(messages[0]?.gift, {
        cards: [{ cardCode: regularCard?.code ?? 0, grade: 0, level: 1 }],
      });
      assert.deepInclude(messages[0], { playerId: player.id, revisionId: id });
      assert.strictEqual(messages[0]?.subject, "Chuu joined [+ +]");

      assert.strictEqual(yield* reasonOf(groups.removeMember(admin, member)), "is_live");
      yield* publish(admin);
      assert.strictEqual(yield* db.$count(mail), 1);
    }),
  );

  it.effect("come out as a whole, with card edges of their own", () =>
    Effect.gen(function* () {
      const groups = yield* GroupLibrary;
      const library = yield* ThemeLibrary;
      const edges = yield* EdgeLibrary;
      const admin = yield* addAdmin("Kai");
      const look3 = {
        name: "ODD",
        emblem: png("emblem", 1),
        cover: png("cover", 1),
        background: png("background", 1),
      };
      assert.strictEqual(yield* reasonOf(groups.create(admin, look3, band([1, 2]))), "group_size");
      const group = yield* groups.create(admin, look3, band([3, 1, 2]));
      const members = (yield* groups.find(group))?.members ?? [];
      assert.deepStrictEqual(
        members.map(({ name }) => name),
        ["HaSeul", "HeeJin", "HyunJin"],
      );
      const edgesCode = yield* edges.create(admin, "Clouds", {
        C: edge(1),
        B: edge(2),
        A: edge(3),
        S: edge(4),
        R: edge(5),
      });
      const theme = yield* library.create(admin, false, look("Girl Front", edgesCode, group));
      for (const { code } of members.slice(1)) yield* library.putCard(card(theme, code, false, 1));
      yield* library.setReleased(admin, theme, true);
      assert.deepStrictEqual(yield* changesNow, []);
      assert.isTrue((yield* library.find(theme))?.isWaiting);

      yield* library.putCard(card(theme, members[0]?.code ?? 0, false, 1));
      assert.deepStrictEqual(yield* changesNow, ["group_added", "theme_added"]);
      const { catalog } = yield* publish(admin);
      const added = catalog.edges.find(({ code }) => code === edgesCode);
      assert.match(added?.pictures.R ?? "", /^\/custom\/[0-9a-f]{64}\.png$/);
      assert.strictEqual(yield* reasonOf(edges.remove(admin, edgesCode)), "edges_are_used");
      assert.strictEqual(yield* reasonOf(groups.remove(admin, group)), "is_live");
    }),
  );

  it.effect(
    "take over a theme and a song, and owners of a card without a place get another one",
    () =>
      Effect.gen(function* () {
        const groups = yield* GroupLibrary;
        const library = yield* ThemeLibrary;
        const { db } = yield* Database;
        const admin = yield* addAdmin("Move");
        const player = yield* addPlayer("Owner");
        const second = yield* library.create(admin, false, look("Blue Blood"));
        const former = (yield* groups.find(PLUS))?.members ?? [];
        for (const [index, { code }] of former.entries())
          yield* library.putCard(card(second, code, false, 10 + index));
        yield* library.setReleased(admin, second, true);
        yield* publish(admin);

        const cardOf = Effect.fnUntraced(function* (theme: number, name: string) {
          const member = former.find((row) => row.name === name)?.code ?? 0;
          const [row] = yield* db
            .select()
            .from(cardDesigns)
            .where(
              and(
                eq(cardDesigns.themeCode, theme),
                eq(cardDesigns.memberCode, member),
                eq(cardDesigns.isPrism, false),
              ),
            );
          return row?.code ?? 0;
        });
        // Only Hi High and this theme have a regular card of HyunJin
        const [lost, instead] = [
          yield* cardOf(second, "HyunJin"),
          yield* cardOf(HI_HIGH, "HyunJin"),
        ];
        const kept = yield* cardOf(second, "HeeJin");
        const stats = { grade: 2, level: 3, energy: 1, score: 1, isEquipped: true } as const;
        yield* db.insert(cards).values([
          { playerId: player.id, cardCode: lost, ...stats },
          { playerId: player.id, cardCode: kept, ...stats },
        ]);
        yield* db.insert(cardBook).values([
          { playerId: player.id, cardCode: lost, grade: 2 },
          { playerId: player.id, cardCode: instead, grade: 0 },
        ]);
        yield* db.insert(mail).values({
          playerId: player.id,
          gift: { kind: "cards", item: 2, cards: [{ cardCode: lost, grade: 1, level: 1 }] },
          subject: "Late",
          description: "",
          expiresAt: new Date(1_000_000_000),
        });

        const others = former.filter(({ name }) => name !== "HyunJin").map(({ artist }) => artist);
        const emblem = {
          name: "Hyper-Ego",
          emblem: png("emblem", 1),
          cover: png("cover", 1),
          background: png("background", 1),
        };
        const group = yield* groups.create(admin, emblem, band(others));
        yield* library.change(admin, second, look("Blue Blood", 0, group));
        yield* groups.moveSong(admin, 1, group);
        assert.deepStrictEqual(yield* changesNow, [
          "group_added",
          "theme_moved",
          "cards_replaced",
          "song_moved",
        ]);

        // Back again, and nothing happened
        yield* library.change(admin, second, look("Blue Blood"));
        yield* groups.moveSong(admin, 1, PLUS);
        assert.deepStrictEqual(yield* changesNow, []);

        yield* library.change(admin, second, look("Blue Blood", 0, group));
        yield* publish(admin);
        const owned = yield* db
          .select({ cardCode: cards.cardCode, grade: cards.grade, isEquipped: cards.isEquipped })
          .from(cards)
          .orderBy(asc(cards.id));
        assert.deepStrictEqual(owned, [
          { cardCode: instead, grade: 2, isEquipped: false },
          { cardCode: kept, grade: 2, isEquipped: true },
        ]);
        const book = yield* db.select().from(cardBook);
        assert.deepStrictEqual(
          book.map(({ cardCode, grade }) => [cardCode, grade]),
          [[instead, 2]],
        );
        const [message] = yield* db.select().from(mail).where(eq(mail.subject, "Late"));
        assert.deepInclude(message?.gift, { cards: [{ cardCode: instead, grade: 1, level: 1 }] });
        assert.strictEqual(
          yield* reasonOf(library.change(admin, HI_HIGH, look("Hi High", 0, group))),
          "owned_cards",
        );
      }),
  );

  it.effect("have a solo artist three times", () =>
    Effect.gen(function* () {
      const groups = yield* GroupLibrary;
      const admin = yield* addAdmin("Solo");
      const solo = {
        name: "Chuu",
        emblem: png("emblem", 1),
        cover: png("cover", 1),
        background: png("background", 1),
      };
      const lineup = { kind: "solo", artist: CHUU, lettering: soloLettering(10) } as const;
      const code = yield* groups.create(admin, solo, lineup);
      const members = (yield* groups.find(code))?.members;
      assert.deepStrictEqual(
        members?.map(({ name, position, hasPlainName }) => ({ name, position, hasPlainName })),
        [
          { name: "Chuu Vocal", position: "Vocal", hasPlainName: false },
          { name: "Chuu Dance", position: "Dance", hasPlainName: false },
          { name: "Chuu Rhythm", position: "Rhythm", hasPlainName: false },
        ],
      );

      // The next solo album starts with the pictures of this one
      const [vocal] = members ?? [];
      yield* groups.putMemberPictures(admin, vocal?.code ?? 0, {
        portrait: png("portrait", 7),
        placeholder: undefined,
        lettering: undefined,
      });
      const first = yield* placesIn(code);
      const next = yield* groups.create(admin, solo, { ...lineup, lettering: soloLettering(20) });
      assert.deepStrictEqual(yield* placesIn(next), first);

      // A new name keeps the positions
      const profile = {
        name: "Kim Jiwoo",
        birthday: null,
        debutedOn: null,
        debutAlbum: null,
        lettering: png("lettering", 30),
      };
      const unchanged = { portrait: undefined, placeholder: undefined };
      yield* groups.changeArtist(admin, CHUU, profile, soloLettering(40), unchanged);
      const renamed = yield* placesIn(next);
      const { Vocal, Dance, Rhythm } = soloLettering(40);
      const { save } = yield* Pictures;
      assert.deepStrictEqual(
        renamed.map(({ lettering }) => lettering),
        yield* Effect.forEach([Vocal, Dance, Rhythm], (picture) => save("lettering", picture)),
      );
      assert.deepStrictEqual(yield* placesIn(code), renamed);

      yield* groups.remove(admin, next);
      yield* groups.remove(admin, code);
      assert.isUndefined(yield* groups.find(code));
    }),
  );
});

layer(TestPanel)("Artists", (it) => {
  it.effect("take a new name to all their groups", () =>
    Effect.gen(function* () {
      const groups = yield* GroupLibrary;
      const admin = yield* addAdmin("Mina");
      const profile = {
        name: "Heejin",
        birthday: "2000-10-19",
        debutedOn: null,
        debutAlbum: null,
        lettering: png("lettering", 1),
      };
      const unchanged = { portrait: undefined, placeholder: undefined };
      yield* groups.changeArtist(admin, 1, profile, soloLettering(50), unchanged);
      assert.deepStrictEqual(yield* changesNow, ["group_changed", "artist_changed"]);
      assert.strictEqual((yield* groups.find(PLUS))?.members[0]?.name, "Heejin");
      assert.strictEqual(yield* reasonOf(groups.removeArtist(admin, 1)), "artist_is_used");

      const face = { small: png("smallCard", 1), large: png("largeCard", 1) };
      yield* groups.createArtist(
        admin,
        { ...profile, name: "Hyeju" },
        { portrait: png("portrait", 1), placeholder: face },
      );
      const hyeju = (yield* groups.listArtists()).find(({ name }) => name === "Hyeju");
      assert.deepStrictEqual(hyeju?.groups, []);
      yield* groups.removeArtist(admin, hyeju?.code ?? 0);
      assert.strictEqual((yield* groups.listArtists()).length, 4);
    }),
  );
});
