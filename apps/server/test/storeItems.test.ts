import { assert, layer } from "@effect/vitest";
import type { GameCatalog } from "@sslo/content/catalog";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { MissionEvent, RegularMission } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import type { StarPass } from "@sslo/content/passes";
import {
  type ArtistPack,
  type Bundle,
  FIRST_BUNDLE,
  FIRST_NEW_ARTIST_PACK,
  FIRST_NEW_WALLPAPER,
  NO_CLIPS,
  type ProfileSet,
  storeCodesOf,
  type WallpaperAccess,
} from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { ledger, mail } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { GameCode } from "../src/game/GameError.ts";
import {
  ORIGINAL_CATALOG,
  PLAY_MISSIONS,
  PLAY_PASS,
  publish,
  wallpaper,
} from "./originalCatalog.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const HOUR = 60 * 60 * 1000;

const NEW_WALLPAPER = FIRST_NEW_WALLPAPER;
const DIAMONDS = { currency: "diamond", amount: 100 } as const;
const SALE: WallpaperAccess = { kind: "sale", price: DIAMONDS, startsAt: null, endsAt: null };

/** A new set for two members. */
const NEW_SET: ProfileSet = {
  code: 50_001,
  name: "Anniversary",
  group: 1001,
  pictures: [1, 2].map((member) => ({
    code: 50_000 + member,
    member,
    picture: `/custom/${member}.png`,
  })),
};

const PACK: ArtistPack = {
  code: FIRST_NEW_ARTIST_PACK,
  name: "Silent pack",
  artist: 2,
  price: 250,
  isOnSale: true,
  picture: "/custom/pack.png",
  detailPicture: "/custom/details.png",
  handwriting: {
    isUsed: true,
    ready: "/custom/r.png",
    start: "/custom/s.png",
    selectMusic: "/custom/m.png",
  },
  voice: { isUsed: false, clips: NO_CLIPS },
};
const [PACK_PRODUCT] = storeCodesOf(PACK).map(({ code }) => code);

/** The clock of a test starts at nine in the morning in Korea. */
const BUNDLE: Bundle = {
  code: FIRST_BUNDLE,
  name: { english: "Anniversary Set", korean: null },
  text: { english: "All of it!", korean: null },
  picture: "/custom/offer.png",
  price: DIAMONDS,
  contents: [
    { kind: "profile_set", code: NEW_SET.code },
    { kind: "profile_set", code: 25_005 },
    { kind: "background", code: NEW_WALLPAPER },
  ],
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-01-02T00:00",
};

const SET_PRIZE = { kind: "profile_set", code: NEW_SET.code } as const;

const catalogWith = (access: WallpaperAccess, changes: Partial<GameCatalog> = {}): GameCatalog => ({
  ...ORIGINAL_CATALOG,
  wallpapers: [...ORIGINAL_CATALOG.wallpapers, wallpaper(NEW_WALLPAPER, access)],
  profileSets: [...ORIGINAL_CATALOG.profileSets, NEW_SET],
  artistPacks: [...ORIGINAL_CATALOG.artistPacks, PACK],
  ...changes,
});
const publishWith = (
  access: WallpaperAccess,
  changes: Partial<GameCatalog> = {},
  content: GameContent = ORIGINAL_CONTENT,
) => publish(content, catalogWith(access, changes));

const buyWallpaper = (player: TestPlayer, code = NEW_WALLPAPER) =>
  codeOf(player.call("Store.buyLobbyBgItem", code));

const wallpapersOf = (player: TestPlayer) =>
  Effect.map(
    resultOf(
      player.call("Account.getMyLobbyBgList"),
      Schema.Array(Schema.Struct({ bgCode: Schema.Int })),
    ),
    (list) => list.map(({ bgCode }) => bgCode),
  );
const picturesOf = (player: TestPlayer) =>
  resultOf(player.call("Account.getBuyProfileImage"), Schema.Array(Schema.Int));
const diamondsOf = (player: TestPlayer) =>
  Effect.map(getPlayer(player.id), ({ diamonds }) => diamonds);

layer(TestApp)("Wallpapers", (it) => {
  it.effect("are sold once, and only charged once if the game asks again", () =>
    Effect.gen(function* () {
      yield* publishWith(SALE);
      const player = yield* newPlayer("HeeJin");
      assert.notInclude(yield* wallpapersOf(player), NEW_WALLPAPER);
      const codes = yield* Effect.all([buyWallpaper(player), buyWallpaper(player)], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(codes, [GameCode.Ok, GameCode.Ok]);
      assert.strictEqual(yield* diamondsOf(player), 200);
      assert.include(yield* wallpapersOf(player), NEW_WALLPAPER);

      // It can be put into the lobby and on the profile, and is still there after a restart
      const again = yield* player.relogin;
      assert.include(yield* wallpapersOf(again), NEW_WALLPAPER);
      const equip = codeOf(again.call("Account.changeLobbyBgList", NEW_WALLPAPER, true));
      assert.strictEqual(yield* equip, GameCode.Ok);
      const show = codeOf(again.call("Account.changeMyInfo", 4, NEW_WALLPAPER, null));
      assert.strictEqual(yield* show, GameCode.Ok);
    }),
  );

  it.effect("cost nothing if the player has too little", () =>
    Effect.gen(function* () {
      yield* publishWith(SALE);
      const player = yield* newPlayer("HyunJin");
      yield* setPlayer(player.id, { diamonds: 99, rhythmPoints: 1_000 });
      assert.strictEqual(yield* buyWallpaper(player), GameCode.NotEnoughDiamonds);

      yield* TestClock.adjust("1 minute");
      const price = { currency: "rhythm_point", amount: 1_000 } as const;
      yield* publishWith({ ...SALE, price });
      const again = yield* player.relogin;
      assert.strictEqual(yield* buyWallpaper(again), GameCode.Ok);
      const { diamonds, rhythmPoints } = yield* getPlayer(player.id);
      assert.deepStrictEqual([diamonds, rhythmPoints], [99, 0]);

      const other = yield* newPlayer("HaSeul");
      yield* setPlayer(other.id, { rhythmPoints: 999 });
      assert.strictEqual(yield* buyWallpaper(other), GameCode.NotEnoughRhythmPoints);
    }),
  );

  it.effect("are only sold while they are on sale, at the price that the player sees", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(0);
      yield* publishWith({ ...SALE, startsAt: "1970-01-01T10:00", endsAt: "1970-01-01T11:00" });
      const player = yield* newPlayer("ViVi");
      // One for everyone, one that is a reward, and one that does not exist
      for (const code of [1001, 1012, 9_999])
        assert.strictEqual(yield* buyWallpaper(player, code), GameCode.ProductUnavailable);
      assert.strictEqual(yield* buyWallpaper(player), GameCode.ProductUnavailable);
      yield* TestClock.setTime(2 * HOUR);
      assert.strictEqual(yield* buyWallpaper(player), GameCode.ProductUnavailable);

      yield* publishWith(SALE);
      const again = yield* player.relogin;
      yield* TestClock.adjust("1 minute");
      yield* publishWith({ ...SALE, price: { ...DIAMONDS, amount: 50 } });
      assert.strictEqual(yield* buyWallpaper(again), GameCode.ProductUnavailable);
      assert.strictEqual(yield* diamondsOf(player), 300);
    }),
  );

  it.effect("become free for everyone, after the next login", () =>
    Effect.gen(function* () {
      yield* publishWith({ kind: "reward" });
      const player = yield* newPlayer("YeoJin");
      yield* TestClock.adjust("1 minute");
      yield* publishWith({ kind: "free" });
      assert.notInclude(yield* wallpapersOf(player), NEW_WALLPAPER);
      yield* TestClock.adjust("1 minute");
      assert.include(yield* wallpapersOf(yield* player.relogin), NEW_WALLPAPER);
    }),
  );
});

const Duplicates = Schema.Struct({
  isAvailableToPurchase: Schema.Boolean,
  items: Schema.Array(
    Schema.Struct({
      profileCode: Schema.NullOr(Schema.Int),
      bgCode: Schema.NullOr(Schema.Int),
    }),
  ),
});
const duplicatesOf = (player: TestPlayer) =>
  resultOf(player.call("Store.checkDuplicateItem", 6, BUNDLE.code), Duplicates);
const buyBundle = (player: TestPlayer) => player.call("Store.buyRecommendItem", BUNDLE.code, 0);

layer(TestApp)("Offers with several things", (it) => {
  it.effect("give all of them, once for each player", () =>
    Effect.gen(function* () {
      yield* publishWith({ kind: "reward" }, { bundles: [BUNDLE] });
      const player = yield* newPlayer("KimLip");
      assert.deepStrictEqual(yield* duplicatesOf(player), {
        isAvailableToPurchase: true,
        items: [],
      });
      const given = yield* resultOf(buyBundle(player), RewardList);
      // The game hangs unless each set counts as one
      assert.deepStrictEqual(
        given.map(({ item, quantity, context }) => [item, quantity, context.length]),
        [
          [27, 1, 2],
          [27, 1, 2],
          [56, 1, 1],
        ],
      );
      assert.deepStrictEqual(yield* picturesOf(player), [1012, 1013, 50_001, 50_002]);
      assert.include(yield* wallpapersOf(player), NEW_WALLPAPER);
      assert.strictEqual(yield* diamondsOf(player), 200);

      assert.strictEqual(yield* codeOf(buyBundle(player)), GameCode.SoldOut);
      const { result } = yield* player.call("Store.getBuyCount");
      assert.deepInclude(JSON.parse(JSON.stringify(result))[0], {
        recommendStoreCode: BUNDLE.code,
        cardpackStoreCode: -1,
        buyCnt: 1,
      });
      const picture = codeOf(player.call("Account.changeProfileImage", 50_002));
      assert.strictEqual(yield* picture, GameCode.Ok);
    }),
  );

  it.effect("say what the player has already, and pay diamonds for it", () =>
    Effect.gen(function* () {
      yield* publishWith(SALE, { bundles: [BUNDLE] });
      const player = yield* newPlayer("JinSoul");
      yield* buyWallpaper(player);
      assert.deepStrictEqual(yield* duplicatesOf(player), {
        isAvailableToPurchase: false,
        items: [{ profileCode: null, bgCode: NEW_WALLPAPER }],
      });
      const { result, invoke } = yield* buyBundle(player);
      const given = yield* Schema.decodeUnknownEffect(RewardList)(result);
      assert.deepInclude(given[0], { tag: "duplicateItemReward", item: 9, quantity: 400 });
      assert.deepInclude(invoke, { method: "duplidateBg", params: [NEW_WALLPAPER] });
      assert.strictEqual(yield* diamondsOf(player), 300 - 100 - 100 + 400);
      const { db } = yield* Database;
      const changes = yield* db.select().from(ledger).where(eq(ledger.playerId, player.id));
      assert.includeMembers(
        changes.map(({ reason, change }) => `${reason} ${change}`),
        [`bundle:${BUNDLE.code} -100`, `bundle:${BUNDLE.code} 400`],
      );
    }),
  );

  it.effect("do not ask what the game could not show", () =>
    Effect.gen(function* () {
      const price = { currency: "rhythm_point", amount: 5_000 } as const;
      yield* publishWith(SALE, { bundles: [{ ...BUNDLE, price }] });
      const player = yield* newPlayer("Choerry");
      yield* buyWallpaper(player);
      // The game compares the price with the diamonds, and would send the player there
      assert.isTrue((yield* duplicatesOf(player)).isAvailableToPurchase);
      assert.strictEqual(yield* codeOf(buyBundle(player)), GameCode.Ok);
      assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, 5_000);
    }),
  );

  it.effect("are only sold on their days, and as the player's game shows them", () =>
    Effect.gen(function* () {
      yield* publishWith(SALE);
      const early = yield* newPlayer("Yves");
      yield* TestClock.adjust("1 minute");
      yield* publishWith(SALE, { bundles: [BUNDLE] });
      assert.strictEqual(yield* codeOf(buyBundle(early)), GameCode.ProductUnavailable);

      const player = yield* newPlayer("GoWon");
      yield* setPlayer(player.id, { diamonds: 99 });
      assert.strictEqual(yield* codeOf(buyBundle(player)), GameCode.NotEnoughDiamonds);
      yield* setPlayer(player.id, { diamonds: 300 });
      yield* TestClock.adjust("1 minute");
      const contents = BUNDLE.contents.slice(1);
      yield* publishWith(SALE, { bundles: [{ ...BUNDLE, contents }] });
      assert.strictEqual(yield* codeOf(buyBundle(player)), GameCode.ProductUnavailable);

      yield* TestClock.setTime(15 * HOUR);
      const late = yield* player.relogin;
      assert.strictEqual(yield* codeOf(buyBundle(late)), GameCode.ProductUnavailable);
      assert.strictEqual(yield* diamondsOf(late), 300);
      assert.deepStrictEqual(yield* picturesOf(late), []);
    }),
  );
});

const Missions = Schema.Array(
  Schema.Struct({ code: Schema.Int, progress: Schema.Int, progressId: Schema.Int }),
);

const rewardOf = (response: ReturnType<TestPlayer["call"]>) =>
  Effect.map(resultOf(response, Schema.Struct({ reward: RewardList })), ({ reward }) => reward);

/** An event, a star pass and a daily mission that ask for one song, and give the new things. */
const WITH_REWARDS = (() => {
  const { goal, link } = { goal: { ...NEW_GOALS.songs, count: 1 }, link: null };
  const texts = { title: PLAY_MISSIONS.name, text: PLAY_MISSIONS.name };
  const event: MissionEvent = {
    ...PLAY_MISSIONS,
    tabs: PLAY_MISSIONS.tabs.slice(0, 1).map((tab) => ({
      ...tab,
      missions: [{ ...texts, code: 101, goal, link, reward: SET_PRIZE }],
    })),
  };
  const pass: StarPass = {
    ...PLAY_PASS,
    levels: PLAY_PASS.levels.with(0, {
      points: 100,
      free: SET_PRIZE,
      premium: SET_PRIZE,
      preview: null,
    }),
  };
  const daily: RegularMission = {
    ...texts,
    code: 1,
    period: "daily",
    use: "always",
    goal,
    link,
    reward: { kind: "background", code: NEW_WALLPAPER },
  };
  const times = { startsAt: "1970-01-01T00:00", endsAt: "1970-01-10T00:00" };
  const content: GameContent = {
    ...ORIGINAL_CONTENT,
    events: [
      { ...times, id: 1, kind: "missions", event: event.code },
      { ...times, id: 2, kind: "star_pass", event: pass.code },
    ],
    lastEventId: 2,
  };
  return { content, changes: { events: [event, pass], missions: [daily] } };
})();

layer(TestApp)("New wallpapers and sets as rewards", (it) => {
  it.effect("come from missions of an event, daily missions and levels of a star pass", () =>
    Effect.gen(function* () {
      yield* publishWith({ kind: "reward" }, WITH_REWARDS.changes, WITH_REWARDS.content);
      const player = yield* newPlayer("OliviaHye");
      yield* playSong(player);
      const claim = Effect.fnUntraced(function* (list: string) {
        const [mission] = yield* resultOf(player.call(list), Missions);
        return yield* rewardOf(player.call("Mission.getMissionReward", mission?.progressId));
      });
      const [daily] = yield* claim("Mission.getMissionList");
      assert.deepInclude(daily, { item: 56, context: [{ bgCode: NEW_WALLPAPER }] });
      assert.include(yield* wallpapersOf(player), NEW_WALLPAPER);
      const [ofEvent] = yield* claim("Mission.getEventMissionList");
      assert.deepInclude(ofEvent, { item: 27, quantity: 1 });
      assert.deepStrictEqual(yield* picturesOf(player), [50_001, 50_002]);

      yield* player.call("StarPass.getPassStatus");
      const [ofPass] = yield* rewardOf(player.call("StarPass.getTierReward", 1, false, 10_002));
      assert.deepInclude(ofPass, { tag: "duplicateItemReward", quantity: 60 });
    }),
  );

  it.effect("wait until the player has downloaded them", () =>
    Effect.gen(function* () {
      yield* publish(ORIGINAL_CONTENT);
      const player = yield* newPlayer("Chuu");
      yield* TestClock.adjust("1 minute");
      const revisionId = yield* publishWith(
        { kind: "reward" },
        WITH_REWARDS.changes,
        WITH_REWARDS.content,
      );
      // A gift from the panel, which names the publication that has what is inside
      const { db } = yield* Database;
      yield* db.insert(mail).values({
        playerId: player.id,
        gift: SET_PRIZE,
        subject: "Hello",
        description: "Hello",
        revisionId,
        expiresAt: new Date(HOUR),
      });
      const messages = ({ call }: TestPlayer) =>
        resultOf(
          call("PostBox.getMessageList"),
          Schema.Array(Schema.Struct({ objectID: Schema.Int })),
        );
      assert.deepStrictEqual(yield* messages(player), []);
      assert.deepStrictEqual(
        yield* resultOf(player.call("Mission.getEventMissionList"), Missions),
        [],
      );
      yield* TestClock.adjust("1 minute");
      const later = yield* player.relogin;
      const [message] = yield* messages(later);
      yield* later.call("PostBox.takeAttachment", message?.objectID, true);
      assert.deepStrictEqual(yield* picturesOf(later), [50_001, 50_002]);
      assert.strictEqual(
        (yield* resultOf(later.call("Mission.getEventMissionList"), Missions)).length,
        1,
      );
    }),
  );
});

const OwnPacks = Schema.Array(Schema.Struct({ artistPackCode: Schema.Int }));

layer(TestApp)("Artist packs", (it) => {
  it.effect(
    "can be without a voice, and stay with their owners when they are not sold any more",
    () =>
      Effect.gen(function* () {
        yield* publishWith(SALE);
        const player = yield* newPlayer("HeeJin");
        const [bought] = yield* resultOf(
          player.call("Store.buyArtistPack", PACK_PRODUCT),
          RewardList,
        );
        assert.deepInclude(bought, { tag: "buyArtistPack", item: 83, quantity: 1 });
        assert.strictEqual(yield* diamondsOf(player), 50);

        yield* TestClock.adjust("1 minute");
        const artistPacks = catalogWith(SALE).artistPacks.map((pack) => ({
          ...pack,
          isOnSale: false,
        }));
        yield* publishWith(SALE, { artistPacks });
        const owner = yield* player.relogin;
        assert.deepStrictEqual(yield* resultOf(owner.call("Store.getMyArtistPack"), OwnPacks), [
          { artistPackCode: PACK.code },
        ]);
        const equip = codeOf(owner.call("Store.equipArtistPack", PACK.code, true));
        assert.strictEqual(yield* equip, GameCode.Ok);
        const equipped = Effect.map(getPlayer(player.id), (row) => row.equippedArtistPack);
        assert.strictEqual(yield* equipped, PACK.code);

        const other = yield* newPlayer("HyunJin");
        for (const code of [PACK_PRODUCT, 21])
          assert.strictEqual(
            yield* codeOf(other.call("Store.buyArtistPack", code)),
            GameCode.ProductUnavailable,
          );
        assert.strictEqual(yield* diamondsOf(other), 300);
      }),
  );

  it.effect("cost what the player's game shows", () =>
    Effect.gen(function* () {
      yield* publishWith(SALE);
      const player = yield* newPlayer("HaSeul");
      yield* TestClock.adjust("1 minute");
      const artistPacks = catalogWith(SALE).artistPacks.map((pack) => ({ ...pack, price: 1 }));
      yield* publishWith(SALE, { artistPacks });
      const buy = (session: TestPlayer) =>
        codeOf(session.call("Store.buyArtistPack", PACK_PRODUCT));
      assert.strictEqual(yield* buy(player), GameCode.ProductUnavailable);
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(yield* buy(yield* player.relogin), GameCode.Ok);
      assert.strictEqual(yield* diamondsOf(player), 299);
    }),
  );
});
