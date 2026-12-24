import { assert, describe, it } from "@effect/vitest";
import type { CardDesign, GameCatalog, Group, Release, Song, SongDetails } from "../src/catalog.ts";
import { findCatalogChanges } from "../src/catalogChanges.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";

const NOW = 1_000;

const group = (code: number, name: string, artists: ReadonlyArray<number>): Group => ({
  code,
  name,
  emblem: "/emblem.png",
  cover: "/cover.png",
  background: "/background.png",
  album: null,
  members: artists.map((artist) => ({
    code: code * 100 + artist,
    artist,
    lettering: "/lettering.png",
    portrait: "/portrait.png",
    smallPlaceholder: "/small.png",
    largePlaceholder: "/large.png",
  })),
});

const card = (code: number, member: number, large = "/card.png"): CardDesign => ({
  code,
  member,
  isPrism: false,
  small: "/card.png",
  large,
});

const release = (
  id: number,
  groupCode: number,
  isLimited: boolean,
  cards: ReadonlyArray<CardDesign>,
): Release => ({
  id,
  isLimited,
  tenOffer: null,
  oneOffer: null,
  tenPicture: null,
  onePicture: null,
  backdrop: null,
  releasedAt: null,
  themes: [
    {
      code: id,
      name: `Theme ${id}`,
      group: groupCode,
      edges: 0,
      smallName: "/name.png",
      largeName: "/name.png",
      cards,
    },
  ],
});

const song = (
  code: number,
  name: string,
  groupCode: number,
  changes: Partial<Song> = {},
): Song => ({
  code,
  name,
  group: groupCode,
  isHidden: false,
  details: null,
  ...changes,
});

const LIVE: GameCatalog = {
  artists: ["HeeJin", "HyunJin", "HaSeul", "Chuu"].map((name, index) => ({
    code: index + 1,
    name,
    birthday: null,
    debutedOn: null,
    debutAlbum: null,
  })),
  groups: [group(1, "[+ +]", [1, 2, 3])],
  edges: [
    { code: 0, name: "Basic", pictures: { C: "/c", B: "/b", A: "/a", S: "/s", R: "/r" } },
    { code: 1, name: "Unused", pictures: { C: "/c", B: "/b", A: "/a", S: "/s", R: "/r" } },
  ],
  releases: [release(10, 1, false, [card(1, 101), card(2, 102), card(3, 103)])],
  songs: [song(1, "Hi High", 1)],
  events: [],
  missions: ORIGINAL_MISSIONS,
};

const withChuu = (releases: ReadonlyArray<Release>): GameCatalog => ({
  ...LIVE,
  groups: [group(1, "[+ +]", [1, 2, 4, 3])],
  releases,
});

const REGULAR = LIVE.releases[0] ?? release(10, 1, false, []);
const [THEME] = REGULAR.themes;
const WITH_CARD: Release = {
  ...REGULAR,
  themes: THEME === undefined ? [] : [{ ...THEME, cards: [...THEME.cards, card(4, 104)] }],
};

describe("The next publication", () => {
  it("is the live game while nothing changed", () => {
    const { catalog, waiting, newcomers } = nextCatalog(LIVE, LIVE, new Set(), [], NOW);
    assert.deepStrictEqual(findCatalogChanges(LIVE, catalog), []);
    assert.deepStrictEqual([waiting, newcomers], [[], []]);
  });

  it("holds a new member back until players can get a card of theirs", () => {
    const limited = release(11, 1, true, [card(5, 104)]);
    const early = nextCatalog(withChuu([REGULAR, limited]), LIVE, new Set([11]), [], NOW);
    assert.strictEqual(early.catalog.groups[0]?.members.length, 3);
    assert.deepStrictEqual(early.waiting, [
      { kind: "members", group: "[+ +]", membersWithoutCard: ["Chuu"] },
      { kind: "theme", name: "Theme 11", reason: "no_cards" },
    ]);

    const ready = nextCatalog(withChuu([WITH_CARD, limited]), LIVE, new Set([11]), [], NOW);
    assert.deepStrictEqual(ready.waiting, []);
    assert.deepStrictEqual(ready.newcomers, [{ group: "[+ +]", name: "Chuu", card: 4 }]);
    assert.deepStrictEqual(
      ready.catalog.releases.map(({ releasedAt }) => releasedAt),
      [null, NOW],
    );
    assert.deepStrictEqual(findCatalogChanges(LIVE, ready.catalog), [
      { kind: "members_added", group: "[+ +]", members: ["Chuu"] },
      { kind: "cards_added", theme: "Theme 10", members: ["Chuu"] },
      { kind: "theme_added", name: "Theme 11", group: "[+ +]", isLimited: true, cards: 1 },
    ]);
  });

  it("only brings themes that were released, and groups that are complete", () => {
    const cards = [card(6, 201), card(7, 202)];
    const draft = {
      ...LIVE,
      groups: [...LIVE.groups, group(2, "ODD", [1, 2, 3])],
      releases: [...LIVE.releases, release(12, 2, false, cards)],
    };
    assert.deepStrictEqual(nextCatalog(draft, LIVE, new Set(), [], NOW).waiting, [
      { kind: "group", group: "ODD", membersWithoutCard: ["HeeJin", "HyunJin", "HaSeul"] },
    ]);
    const incomplete = nextCatalog(draft, LIVE, new Set([12]), [], NOW);
    assert.strictEqual(incomplete.catalog.groups.length, 1);
    assert.deepStrictEqual(incomplete.waiting, [
      { kind: "group", group: "ODD", membersWithoutCard: ["HaSeul"] },
      { kind: "theme", name: "Theme 12", reason: "group_waits" },
    ]);

    const complete = {
      ...draft,
      releases: [...LIVE.releases, release(12, 2, false, [...cards, card(8, 203)])],
    };
    const { catalog, waiting, newcomers } = nextCatalog(complete, LIVE, new Set([12]), [], NOW);
    assert.deepStrictEqual([waiting, newcomers], [[], []]);
    assert.deepStrictEqual(
      findCatalogChanges(LIVE, catalog).map(({ kind }) => kind),
      ["group_added", "theme_added"],
    );
  });
});

describe("Moving a theme to another group", () => {
  /** A second theme and song of the group, which move to a new group without HaSeul and with someone else. */
  const other = release(20, 1, false, [card(21, 101), card(22, 102), card(23, 103)]);
  const live: GameCatalog = {
    ...LIVE,
    releases: [REGULAR, other],
    songs: [...LIVE.songs, song(2, "Blue Blood", 1)],
  };
  const moved = release(20, 2, false, [card(21, 201), card(22, 202)]);
  const draft: GameCatalog = {
    ...live,
    groups: [...live.groups, group(2, "Hyper-Ego", [1, 2])],
    releases: [REGULAR, moved],
    songs: [...LIVE.songs, song(2, "Blue Blood", 2)],
  };

  it("swaps the cards of members who are not in it", () => {
    const { catalog, waiting, replaced, unequipped } = nextCatalog(draft, live, new Set(), [], NOW);
    assert.deepStrictEqual(waiting, []);
    assert.deepStrictEqual(replaced, [{ from: 23, to: 3 }]);
    assert.deepStrictEqual(unequipped, []);
    assert.deepStrictEqual(findCatalogChanges(live, catalog), [
      { kind: "group_added", name: "Hyper-Ego", members: 2 },
      { kind: "theme_moved", name: "Theme 20", from: "[+ +]", to: "Hyper-Ego" },
      { kind: "cards_replaced", theme: "Theme 20", members: ["HaSeul"] },
      { kind: "song_moved", name: "Blue Blood", from: "[+ +]", to: "Hyper-Ego" },
    ]);
  });

  it("leaves everything where it was while the group or a swap is not possible", () => {
    const early = nextCatalog(
      { ...draft, groups: [...live.groups, group(2, "Hyper-Ego", [1, 2, 4])] },
      live,
      new Set(),
      [],
      NOW,
    );
    assert.deepStrictEqual(findCatalogChanges(live, early.catalog), []);
    assert.deepStrictEqual(
      early.waiting.map(({ kind }) => kind),
      ["group", "theme"],
    );

    const onlyThere = { ...live, releases: [other] };
    const stuck = nextCatalog({ ...draft, releases: [moved] }, onlyThere, new Set(), [], NOW);
    assert.deepStrictEqual(stuck.waiting, [
      { kind: "theme", name: "Theme 20", reason: "owned_cards" },
    ]);
    assert.deepStrictEqual(stuck.replaced, []);
  });

  it("empties the places that two cards could share", () => {
    const both = { ...live, groups: draft.groups, releases: [REGULAR, other] };
    const { unequipped } = nextCatalog(draft, both, new Set(), [], NOW);
    assert.deepStrictEqual(unequipped, [21, 22]);
  });
});

describe("Catalogue changes", () => {
  it("notice when only the small picture of a card is another one", () => {
    const changes = findCatalogChanges(LIVE, {
      ...LIVE,
      releases: LIVE.releases.map((old) => ({
        ...old,
        themes: old.themes.map((theme) => ({
          ...theme,
          cards: theme.cards.map((row) => (row.code === 1 ? { ...row, small: "/new.png" } : row)),
        })),
      })),
    });
    assert.deepStrictEqual(changes, [
      { kind: "cards_changed", theme: "Theme 10", members: ["HeeJin"] },
    ]);
  });

  it("name the members whose pictures were replaced", () => {
    const replaced = release(10, 1, false, [card(1, 101, "/new.png"), card(2, 102), card(3, 103)]);
    const changes = findCatalogChanges(LIVE, {
      ...LIVE,
      artists: LIVE.artists.map((artist) => ({ ...artist, birthday: "2000-10-19" })).slice(0, 1),
      groups: LIVE.groups.map((old) => ({ ...old, emblem: "/other.png" })),
      releases: [{ ...replaced, themes: replaced.themes.map((old) => ({ ...old, edges: 1 })) }],
    });
    assert.deepStrictEqual(changes, [
      { kind: "group_changed", name: "[+ +]" },
      { kind: "theme_changed", name: "Theme 10" },
      { kind: "cards_changed", theme: "Theme 10", members: ["HeeJin"] },
      { kind: "artist_changed", name: "HeeJin" },
    ]);
  });
});

describe("Songs", () => {
  const details: SongDetails = {
    trackNumber: 4,
    releasedOn: "2025-06-13",
    genre: 0,
    audio: "/custom/a.ogg",
    preview: "/custom/p.ogg",
    easy: "/custom/4.seq",
    normal: "/custom/7.seq",
    hard: "/custom/13.seq",
    seconds: 87,
    easyNotes: 165,
    normalNotes: 349,
    hardNotes: 616,
  };
  const NEW = 30_001;
  const next = (draft: GameCatalog, live = LIVE) => {
    const { catalog, waiting } = nextCatalog(draft, live, new Set([12]), [], NOW);
    return { catalog, waiting, changes: findCatalogChanges(live, catalog) };
  };

  it("come out at once in a group whose songs already have a picture", () => {
    const draft = { ...LIVE, songs: [...LIVE.songs, song(NEW, "Goddess", 1, { details })] };
    const { waiting, changes } = next(draft);
    assert.deepStrictEqual(waiting, []);
    assert.deepStrictEqual(changes, [{ kind: "song_added", name: "Goddess", group: "[+ +]" }]);
  });

  it("wait for their group, and for a picture of the album", () => {
    const icarus = group(2, "Club Icarus", [1, 2, 3]);
    const draft = {
      ...LIVE,
      groups: [...LIVE.groups, icarus],
      songs: [...LIVE.songs, song(NEW, "Goddess", 2, { details })],
    };
    assert.deepInclude(next(draft).waiting, {
      kind: "song",
      name: "Goddess",
      reason: "group_waits",
    });

    const cards = [card(6, 201), card(7, 202), card(8, 203)];
    const released = { ...draft, releases: [...LIVE.releases, release(12, 2, false, cards)] };
    assert.deepStrictEqual(next(released).waiting, [
      { kind: "song", name: "Goddess", reason: "no_album_picture" },
    ]);

    const album = { picture: "/custom/icarus.png", colour: "#102030", textColour: "#ffffff" };
    const ready = { ...released, groups: [...LIVE.groups, { ...icarus, album }] };
    const { catalog, waiting } = next(ready);
    assert.deepStrictEqual(waiting, []);
    assert.strictEqual(catalog.songs.length, 2);
  });

  it("tell a new recording, new facts and hiding apart", () => {
    const live = { ...LIVE, songs: [song(1, "Hi High", 1), song(NEW, "Goddess", 1, { details })] };
    const change = (changed: Song) =>
      next(
        { ...live, songs: live.songs.map((old) => (old.code === changed.code ? changed : old)) },
        live,
      ).changes.map(({ kind }) => kind);
    assert.deepStrictEqual(change(song(1, "Hi High", 1, { details })), ["song_recorded"]);
    assert.deepStrictEqual(
      change(song(NEW, "Goddess", 1, { details: { ...details, easy: "/custom/new.seq" } })),
      ["song_recorded"],
    );
    assert.deepStrictEqual(
      change(song(NEW, "Goddess", 1, { details: { ...details, trackNumber: 5 } })),
      ["song_changed"],
    );
    assert.deepStrictEqual(change(song(NEW, "Goddess", 1, { details, isHidden: true })), [
      "song_hidden",
    ]);
  });
});
