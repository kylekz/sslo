import { describeChange, describeWaiting } from "@/lib/describe";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { GroupLibrary } from "@/lib/server/groupLibrary.server";
import { Pictures } from "@/lib/server/pictures.server";
import { collectiblesIn } from "@/lib/server/prizeOptions.server";
import { SongFiles } from "@/lib/server/songFiles.server";
import {
  type ArtistPackDesign,
  type BundleDesign,
  StoreLibrary,
  type WallpaperDesign,
} from "@/lib/server/storeLibrary.server";
import { assert, layer } from "@effect/vitest";
import type { Admin } from "@sslo/auth/AdminSessions";
import { FIRST_NEW_CODE } from "@sslo/content/catalog";
import {
  FIRST_BUNDLE,
  FIRST_NEW_ARTIST_PACK,
  FIRST_NEW_WALLPAPER,
  NO_CLIPS,
} from "@sslo/content/storeItems";
import { Effect } from "effect";
import { addAdmin, CHUU, HEEJIN, ogg, PLUS, png, reasonOf, TestPanel } from "./TestPanel.ts";

const text = (english: string) => ({ english, korean: null });

const newWallpaper = Effect.fnUntraced(function* (
  access: WallpaperDesign["access"],
  name = "Anniversary",
) {
  const pictures = yield* Pictures;
  return {
    name,
    group: PLUS,
    small: yield* pictures.save("smallWallpaper", png("smallWallpaper", 1)),
    large: yield* pictures.save("largeWallpaper", png("largeWallpaper", 2)),
    access,
  } satisfies WallpaperDesign;
});

const faceOf = (content: number) =>
  Effect.flatMap(Pictures, (pictures) =>
    pictures.save("profilePicture", png("profilePicture", content)),
  );

const publish = Effect.fnUntraced(function* (admin: Admin) {
  const editor = yield* ContentEditor;
  yield* editor.publish(admin, (yield* editor.read()).version);
});

const liveCatalog = Effect.flatMap(Draft, ({ live }) => Effect.map(live, ({ catalog }) => catalog));

layer(TestPanel)("Things in the shop", (it) => {
  it.effect("get numbers above those of the game, and come with the next publication", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("HeeJin");
      const library = yield* StoreLibrary;
      const editor = yield* ContentEditor;
      const picture = yield* (yield* Pictures).save("shopPack", png("shopPack", 3));
      yield* library.saveWallpaper(admin, null, yield* newWallpaper({ kind: "reward" }));
      yield* library.saveProfileSet(admin, null, {
        name: "Anniversary",
        group: PLUS,
        pictures: [
          { member: HEEJIN, picture: yield* faceOf(1) },
          { member: HEEJIN + 1, picture: yield* faceOf(2) },
        ],
      });
      const offer: BundleDesign = {
        name: text("Anniversary Set"),
        text: text("All of it!"),
        picture,
        price: { currency: "diamond", amount: 500 },
        contents: [
          { kind: "background", code: FIRST_NEW_WALLPAPER },
          { kind: "profile_set", code: FIRST_NEW_CODE },
        ],
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-01-05T14:00",
      };
      yield* library.saveBundle(admin, null, offer);
      const missing = [{ kind: "background", code: 1 }] as const;
      yield* library.saveBundle(admin, null, {
        ...offer,
        name: text("Not ready"),
        contents: missing,
      });

      const { changes, waiting } = yield* editor.read();
      const game = { releases: [], products: [], events: [] };
      assert.deepStrictEqual(
        changes.map((change) => describeChange(game, change).title),
        ["Wallpaper Anniversary", "Profile pictures Anniversary", "Offer Anniversary Set"],
      );
      assert.deepStrictEqual(
        waiting.map((item) => describeWaiting(item).title),
        ["Offer Not ready"],
      );
      yield* publish(admin);

      const { wallpapers, profileSets, bundles } = yield* liveCatalog;
      assert.deepInclude(wallpapers[0], { code: FIRST_NEW_WALLPAPER, name: "Anniversary" });
      assert.deepStrictEqual(
        profileSets[0]?.pictures.map(({ code, member }) => [code, member]),
        [
          [FIRST_NEW_CODE, HEEJIN],
          [FIRST_NEW_CODE + 1, HEEJIN + 1],
        ],
      );
      assert.deepStrictEqual(bundles, [{ ...offer, code: FIRST_BUNDLE }]);
      const statuses = (yield* library.list()).bundles.map(({ status }) => status);
      assert.deepStrictEqual(statuses, ["draft", "live"]);
    }),
  );

  it.effect("cannot be taken away from players", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("HyunJin");
      const library = yield* StoreLibrary;
      const [published] = (yield* liveCatalog).profileSets;
      if (published === undefined) return yield* Effect.die("there is a set");
      const { code, name, group, pictures } = published;
      const [first] = pictures;
      if (first === undefined) return yield* Effect.die("the set has pictures");
      const design = { name, group, pictures: [first] };
      const isLive = "is_live" as const;
      assert.strictEqual(yield* reasonOf(library.saveProfileSet(admin, code, design)), isLive);
      assert.strictEqual(yield* reasonOf(library.remove(admin, "profile_set", code)), isLive);
      assert.strictEqual(
        yield* reasonOf(library.remove(admin, "bundle", FIRST_BUNDLE)),
        "was_on_sale",
      );
      yield* library.remove(admin, "bundle", FIRST_BUNDLE + 1);

      // Another picture for somebody, and one for a new member, leave the numbers alone
      const face = yield* faceOf(9);
      yield* library.saveProfileSet(admin, code, {
        ...design,
        pictures: [
          { member: HEEJIN + 2, picture: face },
          { member: HEEJIN + 1, picture: face },
          first,
        ],
      });
      const { draft } = yield* (yield* Draft).catalogs;
      assert.deepStrictEqual(
        draft.profileSets[0]?.pictures.map((picture) => [picture.member, picture.picture === face]),
        [
          [HEEJIN, false],
          [HEEJIN + 1, true],
          [HEEJIN + 2, true],
        ],
      );
    }),
  );

  it.effect("stay free once everyone has them", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("HaSeul");
      const library = yield* StoreLibrary;
      const free = yield* newWallpaper({ kind: "free" }, "For everyone");
      yield* library.saveWallpaper(admin, null, free);
      const price = { currency: "rhythm_point", amount: 5_000 } as const;
      const access = { kind: "sale", price, startsAt: null, endsAt: null } as const;
      const code = FIRST_NEW_WALLPAPER + 1;
      // Nobody has it yet
      yield* library.saveWallpaper(admin, code, { ...free, access });
      yield* library.saveWallpaper(admin, code, free);
      yield* publish(admin);
      const change = library.saveWallpaper(admin, code, { ...free, access });
      assert.strictEqual(yield* reasonOf(change), "stays_free");
      // A prize can only be something that not everyone has
      assert.deepStrictEqual(collectiblesIn(yield* liveCatalog).backgrounds, [
        { code: FIRST_NEW_WALLPAPER, name: "Anniversary" },
      ]);
    }),
  );

  it.effect("can be an artist pack without a voice, or with one that the game can play", () =>
    Effect.gen(function* () {
      const admin = yield* addAdmin("YeoJin");
      const library = yield* StoreLibrary;
      const pictures = yield* Pictures;
      const button = yield* pictures.save("handwriting", png("handwriting", 1));
      const pack: ArtistPackDesign = {
        name: "HeeJin ARTIST PACK",
        artist: 1,
        price: 500,
        isOnSale: true,
        picture: yield* pictures.save("artistPack", png("artistPack", 1)),
        detailPicture: yield* pictures.save("artistPackDetails", png("artistPackDetails", 1)),
        handwriting: { isUsed: true, ready: button, start: button, selectMusic: button },
        voice: { isUsed: false, clips: NO_CLIPS },
      };
      yield* library.saveArtistPack(admin, null, pack);
      assert.deepStrictEqual((yield* (yield* Draft).catalogs).next.catalog.artistPacks, [
        { ...pack, code: FIRST_NEW_ARTIST_PACK },
      ]);

      const withClip = (ready: string) =>
        library.saveArtistPack(admin, FIRST_NEW_ARTIST_PACK, {
          ...pack,
          voice: { isUsed: true, clips: { ...NO_CLIPS, ready } },
        });
      assert.strictEqual(yield* reasonOf(withClip("/custom/nothing.ogg")), "unusable_clip");
      for (const clip of [new Uint8Array(100), ogg(16)])
        assert.strictEqual(yield* reasonOf(library.saveClip(clip)), "unusable_clip");
      const clip = yield* library.saveClip(ogg(3));
      assert.isDefined(yield* (yield* SongFiles).read(clip));
      yield* withClip(clip);

      // Someone who is in no album has no number that the game knows
      yield* library.saveArtistPack(admin, null, { ...pack, name: "Chuu", artist: CHUU });
      const { waiting } = yield* (yield* ContentEditor).read();
      assert.deepInclude(waiting, { kind: "artist_pack", name: "Chuu" });
      const groups = yield* GroupLibrary;
      assert.strictEqual(yield* reasonOf(groups.removeArtist(admin, CHUU)), "artist_is_used");
      yield* library.remove(admin, "artist_pack", FIRST_NEW_ARTIST_PACK + 1);
      yield* groups.removeArtist(admin, CHUU);
    }),
  );
});
