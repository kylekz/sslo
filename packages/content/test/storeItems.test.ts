import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import type { GameCatalog, Group } from "../src/catalog.ts";
import { findCatalogChanges } from "../src/catalogChanges.ts";
import { momentOf } from "../src/koreanDays.ts";
import { nextCatalog } from "../src/nextCatalog.ts";
import {
  type ArtistPack,
  Bundle,
  FIRST_NEW_ARTIST_PACK,
  Handwriting,
  isOnSaleAt,
  NO_CLIPS,
  type ProfileSet,
  storeCodesOf,
  Voice,
  type Wallpaper,
  WallpaperAccess,
} from "../src/storeItems.ts";
import { EMPTY_CATALOG } from "./emptyCatalog.ts";

const ALBUM: Group = {
  code: 1,
  name: "[+ +]",
  emblem: "/emblem.png",
  cover: "/cover.png",
  background: "/background.png",
  album: null,
  members: [11, 12].map((code, index) => ({
    code,
    artist: index + 1,
    lettering: "/lettering.png",
    portrait: "/portrait.png",
    smallPlaceholder: "/small.png",
    largePlaceholder: "/large.png",
  })),
};

const wallpaper = (code: number, access: WallpaperAccess, group = 1): Wallpaper => ({
  code,
  name: `Wallpaper ${code}`,
  group,
  small: "/small.png",
  large: "/large.png",
  access,
});

const SET: ProfileSet = {
  code: 5,
  name: "HEAT",
  group: 1,
  pictures: [11, 12].map((member) => ({ code: member * 10, member, picture: "/picture.png" })),
};

const SILENT: Voice = { isUsed: false, clips: NO_CLIPS };

const PACK: ArtistPack = {
  code: 7,
  name: "HeeJin",
  artist: 1,
  price: 500,
  isOnSale: true,
  picture: "/pack.png",
  detailPicture: "/details.png",
  handwriting: { isUsed: true, ready: "/r.png", start: "/s.png", selectMusic: "/m.png" },
  voice: SILENT,
};

const BUNDLE: Bundle = {
  code: 20_001,
  name: { english: "HEAT Set", korean: null },
  text: { english: "All of it!", korean: null },
  picture: "/offer.png",
  price: { currency: "diamond", amount: 500 },
  contents: [
    { kind: "profile_set", code: 5 },
    { kind: "background", code: 3 },
  ],
  startsAt: "2026-12-25T14:00",
  endsAt: "2027-01-05T14:00",
};

const LIVE: GameCatalog = {
  ...EMPTY_CATALOG,
  artists: ["HeeJin", "HyunJin"].map((name, index) => ({
    code: index + 1,
    name,
    birthday: null,
    debutedOn: null,
    debutAlbum: null,
  })),
  groups: [ALBUM],
  wallpapers: [wallpaper(1, { kind: "free" }), wallpaper(3, { kind: "reward" })],
  profileSets: [SET],
  artistPacks: [PACK],
};

const next = (draft: GameCatalog, live = LIVE) => nextCatalog(draft, live, new Set(), [], 0);

describe("The next publication", () => {
  it("has offers whose contents are in it", () => {
    const { catalog, waiting } = next({ ...LIVE, bundles: [BUNDLE] });
    assert.deepStrictEqual(waiting, []);
    assert.deepStrictEqual(catalog.bundles, [BUNDLE]);
    assert.deepStrictEqual(findCatalogChanges(LIVE, catalog), [
      { kind: "item_added", item: "bundle", name: "HEAT Set" },
    ]);
  });

  it("leaves out offers with something that is missing, or that everyone has", () => {
    for (const code of [1, 99]) {
      const contents = [{ kind: "background", code }] as const;
      const { catalog, waiting } = next({ ...LIVE, bundles: [{ ...BUNDLE, contents }] });
      assert.deepStrictEqual(waiting, [{ kind: "bundle", name: "HEAT Set" }]);
      assert.deepStrictEqual(catalog.bundles, []);
    }
  });

  it("keeps what is live until the album or the artist of the new version is ready", () => {
    const { catalog, waiting } = next({
      ...LIVE,
      wallpapers: [
        wallpaper(1, { kind: "free" }),
        wallpaper(3, { kind: "reward" }, 2),
        wallpaper(4, { kind: "reward" }, 2),
      ],
      profileSets: [{ ...SET, group: 2 }],
      artistPacks: [{ ...PACK, artist: 3 }],
    });
    assert.deepStrictEqual(waiting, [
      { kind: "wallpaper", name: "Wallpaper 3" },
      { kind: "wallpaper", name: "Wallpaper 4" },
      { kind: "profile_set", name: "HEAT" },
      { kind: "artist_pack", name: "HeeJin" },
    ]);
    assert.deepStrictEqual(catalog, LIVE);
  });

  it("only has pictures of members who are in the game", () => {
    const pictures = [...SET.pictures, { code: 130, member: 13, picture: "/picture.png" }];
    const { catalog } = next({ ...LIVE, profileSets: [{ ...SET, pictures }] });
    assert.deepStrictEqual(catalog, LIVE);
  });
});

describe("Things in the shop", () => {
  it("can be on sale without a beginning or an end", () => {
    const always = { startsAt: null, endsAt: null };
    const { startsAt, endsAt } = BUNDLE;
    assert.isTrue(isOnSaleAt(always, 0));
    assert.isFalse(isOnSaleAt({ ...always, startsAt }, momentOf(startsAt) - 1));
    assert.isTrue(isOnSaleAt({ startsAt, endsAt }, momentOf(startsAt)));
    assert.isTrue(isOnSaleAt({ startsAt, endsAt }, momentOf(endsAt) - 1));
    assert.isFalse(isOnSaleAt({ startsAt, endsAt }, momentOf(endsAt)));
  });

  it("have a number for each kind of phone, as in the original game", () => {
    const codesOf = (pack: number) => storeCodesOf({ code: pack }).map(({ code }) => code);
    assert.deepStrictEqual(codesOf(0), [0, 1, 2]);
    assert.deepStrictEqual(codesOf(10), [30, 31, 32]);
    assert.deepStrictEqual(codesOf(FIRST_NEW_ARTIST_PACK), [3_003, 3_004, 3_005]);
  });

  it("cannot be incomplete, free of charge or over before they start", () => {
    const isBundle = Schema.is(Bundle);
    assert.isTrue(isBundle(BUNDLE));
    assert.isFalse(isBundle({ ...BUNDLE, contents: [] }));
    assert.isFalse(isBundle({ ...BUNDLE, endsAt: BUNDLE.startsAt }));
    assert.isFalse(isBundle({ ...BUNDLE, price: { currency: "diamond", amount: 0 } }));
    assert.isFalse(Schema.is(WallpaperAccess)({ kind: "sale", startsAt: null, endsAt: null }));

    const off = { isUsed: false, ready: null, start: null, selectMusic: null };
    assert.isTrue(Schema.is(Handwriting)(off));
    assert.isFalse(Schema.is(Handwriting)({ ...off, isUsed: true }));
    assert.isTrue(Schema.is(Voice)(SILENT));
    assert.isFalse(Schema.is(Voice)({ ...SILENT, isUsed: true }));
  });
});
