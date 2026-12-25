import { assert, layer } from "@effect/vitest";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { CardPool, Prize } from "@sslo/content/prizes";
import { Database } from "@sslo/database/Database";
import { mail, rolls } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { eq } from "drizzle-orm";
import { DateTime, Effect, Ref, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { CONCERT_BOXES } from "../src/cards/odds.ts";
import { Rewards } from "../src/economy/Rewards.ts";
import { CurrentPlayer, type Invoke } from "../src/game/GameCall.ts";
import { GameCode } from "../src/game/GameError.ts";
import { Pushes } from "../src/game/Pushes.ts";
import { Mailbox } from "../src/mail/Mailbox.ts";
import { type Deed, Deeds } from "../src/missions/deeds.ts";
import { SURE_POWER_UP } from "./CatalogTest.ts";
import { LoadedDice } from "./LoadedDice.ts";
import { ORIGINAL_CATALOG, publish } from "./originalCatalog.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  resultOf,
  RewardList,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const REGULAR: CardPool = { kind: "regular" };
const LIMITED: CardPool = { kind: "limited" };

/** What the test's catalog has. */
const WALLPAPER = 1012;
const PICTURE = 1012;
/** Everything in the set. */
const PICTURES = [PICTURE, 1013];
const PROFILE_SET = 25_005;
const PRISM_CARDS = [7202, 7302];

const LIMITED_PRISM_R = 30_055;

/** Runs something the way a call does, and returns what it sends along with the reply. */
const asCall = Effect.fnUntraced(function* <A, E, R>(
  player: TestPlayer,
  effect: Effect.Effect<A, E, R>,
) {
  const pushes = yield* Ref.make<ReadonlyArray<Invoke>>([]);
  const loggedInAt = DateTime.toDateUtc(yield* DateTime.now);
  const result = yield* effect.pipe(
    Effect.provideService(CurrentPlayer, { id: player.id, loggedInAt }),
    Effect.provideService(Pushes, pushes),
    Effect.provideServiceEffect(Deeds, Ref.make<ReadonlyArray<Deed>>([])),
  );
  return { result, invoke: yield* Ref.get(pushes) };
});

/** Gives something as a mission does. */
const give = Effect.fnUntraced(function* (player: TestPlayer, ...prizes: ReadonlyArray<Prize>) {
  const rewards = yield* Rewards;
  return yield* asCall(
    player,
    rewards.give(yield* getPlayer(player.id), "missionReward", prizes, "test"),
  );
});

const send = Effect.fnUntraced(function* (player: TestPlayer, gift: Gift) {
  const mailbox = yield* Mailbox;
  yield* asCall(player, mailbox.send(player.id, { gift, subject: "A gift", description: "Hi" }));
});

const Messages = Schema.Array(
  Schema.Struct({
    objectID: Schema.Int,
    provideItem: Schema.Int,
    quantity: Schema.Int,
    subject: Schema.String,
  }),
);
const messagesOf = (player: TestPlayer) =>
  resultOf(player.call("PostBox.getMessageList"), Messages);

const take = (player: TestPlayer, id: number | undefined) =>
  player.call("PostBox.takeAttachment", id, true);

const CardList = Schema.Array(
  Schema.Struct({ cardID: Schema.Int, grade: Schema.Int, isPrism: Schema.Boolean }),
);
const cardsIn = (rewards: ReadonlyArray<{ readonly context: ReadonlyArray<unknown> }>) =>
  Schema.decodeUnknownEffect(CardList)(rewards.flatMap(({ context }) => context));

const ownedCards = (player: TestPlayer) =>
  resultOf(player.call("CardInventory.getCardList"), CardList);

/** Everyone starts with 11 cards and room for 200. */
const fillInventory = Effect.fnUntraced(function* (player: TestPlayer, free = 0) {
  yield* (yield* Cards).create(
    player.id,
    Array.from({ length: 189 - free }, () => ({ cardCode: 1001, grade: GRADE.C, level: 1 })),
  );
});

layer(TestApp)("Prizes", (it) => {
  it.effect("give what they say, under the numbers the game has for it", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      yield* LoadedDice.always(0);
      const { result } = yield* give(
        player,
        { kind: "currency", currency: "rhythm_point", quantity: 500 },
        { kind: "currency", currency: "rhythm_point", quantity: 1000 },
        { kind: "theme_changer", quantity: 2 },
        { kind: "single_cards", pool: REGULAR, grade: GRADE.R, isPrism: true, quantity: 2 },
        { kind: "power_ups", percent: 100, quantity: 3 },
        { kind: "pack", pack: "normal", pool: REGULAR, size: 5 },
        { kind: "pack", pack: "premium", pool: REGULAR, size: 1 },
        { kind: "pack", pack: "premium", pool: REGULAR, size: 30 },
        { kind: "pack", pack: "premium", pool: LIMITED, size: 10 },
        { kind: "pack", pack: "prism", pool: LIMITED, size: 5 },
        { kind: "background", code: WALLPAPER },
        { kind: "profile_set", code: PROFILE_SET },
      );
      yield* LoadedDice.next();
      assert.deepStrictEqual(
        result.map(({ item, quantity }) => [item, quantity]),
        [
          [10, 1500],
          [14, 2],
          [68, 2],
          [15, 3],
          [0, 5],
          [1, 1],
          [31, 30],
          [87, 10],
          [98, 5],
          [56, 1],
          // One set, whatever the number of its pictures. The game hangs otherwise
          [27, 1],
        ],
      );
      const { rhythmPoints, themeChangers } = yield* getPlayer(player.id);
      assert.deepStrictEqual([rhythmPoints, themeChangers], [11_500, 2]);
      const cards = yield* ownedCards(player);
      assert.strictEqual(cards.length, 11 + 2 + 3 + 5 + 1 + 30 + 10 + 5);
      assert.strictEqual(cards.filter(({ cardID }) => cardID === SURE_POWER_UP).length, 3);
      assert.strictEqual(
        cards.filter(({ grade, isPrism }) => grade === GRADE.R && isPrism).length,
        // Packs of 30 promise one as well
        3,
      );
    }),
  );

  it.effect("only have cards of their theme, album or artist", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      const codesFrom = Effect.fnUntraced(function* (pool: CardPool, isPrism = false) {
        const { result } = yield* give(player, {
          kind: "single_cards",
          pool,
          grade: GRADE.B,
          isPrism,
          quantity: 12,
        });
        const cards = yield* cardsIn(result);
        assert.isTrue(cards.every(({ grade }) => grade === GRADE.B));
        return new Set(cards.map(({ cardID }) => cardID));
      });
      assert.deepStrictEqual(
        yield* codesFrom({ kind: "artist", artist: 2 }, true),
        new Set([1102]),
      );
      const theme = { kind: "theme", theme: 7002 } as const;
      assert.deepStrictEqual(yield* codesFrom({ ...theme, artist: null }, true), new Set([7202]));
      assert.deepStrictEqual(yield* codesFrom({ ...theme, artist: 1 }, true), new Set([7202]));
      for (const code of yield* codesFrom({ kind: "group", group: 1001 }))
        assert.isBelow(code, 1300);
      for (const code of yield* codesFrom(LIMITED, true)) assert.include(PRISM_CARDS, code);
    }),
  );

  it.effect("open boxes at the odds of the box, and remember what was in them", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      const box: Prize = { kind: "box", options: CONCERT_BOXES.ticket };
      yield* LoadedDice.next(0, 0.399, 0.401, 0.701, 0.901);
      const { result } = yield* give(player, box, box, box, box, box);
      assert.deepStrictEqual(
        result.map(({ item, quantity }) => [item, quantity]),
        [[10, 2500 + 2500 + 5000 + 7500 + 10_000]],
      );
      const { db } = yield* Database;
      const remembered = yield* db.select().from(rolls).where(eq(rolls.playerId, player.id));
      assert.strictEqual(remembered.length, 5);
      for (const [name, options] of Object.entries(CONCERT_BOXES)) {
        const total = options.reduce((sum, { weight }) => sum + weight, 0);
        assert.strictEqual(total, 100, name);
      }
    }),
  );

  it.effect("wait in the mailbox if the cards do not fit, without changing any more", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      yield* fillInventory(player, 3);
      const pack: Prize = { kind: "pack", pack: "premium", pool: LIMITED, size: 5 };
      const powerUps: Prize = { kind: "power_ups", percent: 100, quantity: 2 };
      const { result, invoke } = yield* give(player, pack, powerUps);
      assert.deepStrictEqual(
        result.map(({ item }) => item),
        [15],
      );
      assert.includeMembers(
        invoke.map(({ method }) => method),
        ["exceedMaxCardInventory", "sendCardPackInPostBox"],
      );
      const [overflow] = yield* messagesOf(player);
      // The game recognises Locale@1, and would say that the inventory is full once more later on
      assert.deepInclude(overflow, { provideItem: 86, quantity: 5, subject: "Locale@2" });

      // A pack that was sent closed is opened when the player tries to take it
      yield* send(player, pack);
      const [closed] = yield* messagesOf(player);
      const { db } = yield* Database;
      const giftOf = Effect.fnUntraced(function* (id: number | undefined) {
        const [row] = yield* db
          .select()
          .from(mail)
          .where(eq(mail.id, id ?? 0));
        return row?.gift;
      });
      assert.deepStrictEqual(yield* giftOf(closed?.objectID), pack);
      assert.strictEqual(yield* codeOf(take(player, closed?.objectID)), GameCode.InventoryFull);
      const opened = yield* giftOf(closed?.objectID);
      assert.strictEqual(opened?.kind, "cards");
      assert.strictEqual(
        yield* codeOf(player.call("PostBox.takeAttachmentAll")),
        GameCode.InventoryFull,
      );
      assert.deepStrictEqual(yield* giftOf(closed?.objectID), opened);
      assert.strictEqual((yield* messagesOf(player)).length, 2);

      yield* player.call("Store.buyInvenExpand");
      const taken = yield* resultOf(player.call("PostBox.takeAttachmentAll"), RewardList);
      assert.strictEqual(taken.length, 2);
      assert.deepStrictEqual(yield* messagesOf(player), []);
    }),
  );

  it.effect("never have a card that came out after the player logged in", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1000);
      const player = yield* newPlayer("ViVi");
      yield* TestClock.adjust("1 minute");
      const [regular, , , limited] = ORIGINAL_CATALOG.releases;
      const theme = limited?.themes[0];
      if (regular === undefined || limited === undefined || theme === undefined)
        return assert.fail("the test's catalog has changed");
      const NEW = 50_001;
      const added = {
        ...limited,
        id: NEW,
        themes: [
          {
            ...theme,
            code: NEW,
            cards: theme.cards.map((card, index) => ({ ...card, code: NEW + index })),
          },
        ],
      };
      const catalog = { ...ORIGINAL_CATALOG, releases: [...ORIGINAL_CATALOG.releases, added] };
      yield* publish(ORIGINAL_CONTENT, catalog);

      const prize: Prize = {
        kind: "single_cards",
        pool: LIMITED,
        grade: GRADE.S,
        isPrism: true,
        quantity: 40,
      };
      const drawAs = Effect.fnUntraced(function* (session: TestPlayer) {
        yield* send(session, prize);
        const [message] = yield* messagesOf(session);
        const rewards = yield* resultOf(take(session, message?.objectID), RewardList);
        return new Set((yield* cardsIn(rewards)).map(({ cardID }) => cardID));
      });
      assert.isFalse((yield* drawAs(player)).has(NEW + 1));
      const later = yield* player.relogin;
      assert.isTrue((yield* drawAs(later)).has(NEW + 1));

      // A theme that will only be sold later is not in packs with all limited themes yet
      yield* publish(
        {
          ...ORIGINAL_CONTENT,
          themes: [{ id: 1, release: NEW, startsOn: "1970-01-03", endsOn: "1970-01-05" }],
          lastThemeId: 1,
        },
        catalog,
      );
      const before = yield* player.relogin;
      assert.isFalse((yield* drawAs(before)).has(NEW + 1));
      yield* TestClock.setTime(2 * 24 * 60 * 60 * 1000);
      assert.isTrue((yield* drawAs(before)).has(NEW + 1));
      yield* publish(ORIGINAL_CONTENT);
    }),
  );
});

layer(TestApp)("Wallpapers and profile pictures", (it) => {
  it.effect("can be used once the player owns them, and still after the next login", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("KimLip");
      const equip = (code: number, isEquipped = true, session: TestPlayer = player) =>
        codeOf(session.call("Account.changeLobbyBgList", code, isEquipped));
      const show = codeOf(player.call("Account.changeMyInfo", 4, WALLPAPER, null));
      const choosePicture = codeOf(player.call("Account.changeProfileImage", PICTURE));
      assert.strictEqual(yield* equip(WALLPAPER), GameCode.Generic);
      assert.strictEqual(yield* show, GameCode.Generic);
      assert.strictEqual(yield* choosePicture, GameCode.Generic);

      yield* give(
        player,
        { kind: "background", code: WALLPAPER },
        { kind: "profile_set", code: PROFILE_SET },
      );
      const Backgrounds = Schema.Array(Schema.Struct({ bgCode: Schema.Int }));
      const owned = yield* resultOf(player.call("Account.getMyLobbyBgList"), Backgrounds);
      assert.strictEqual(owned.length, 12);
      assert.deepInclude(owned, { bgCode: WALLPAPER });
      assert.deepStrictEqual(
        yield* resultOf(player.call("Account.getBuyProfileImage"), Schema.Array(Schema.Int)),
        PICTURES,
      );
      assert.strictEqual(yield* equip(WALLPAPER), GameCode.Ok);
      assert.strictEqual(yield* show, GameCode.Ok);
      assert.strictEqual(yield* choosePicture, GameCode.Ok);

      const later = yield* player.relogin;
      const again = yield* getPlayer(later.id);
      assert.deepStrictEqual(again.equippedBackgrounds, [WALLPAPER]);
      assert.strictEqual(again.profilePicture, PICTURE);

      // The slideshow has room for eleven
      for (const code of Array.from({ length: 10 }, (_, index) => 1001 + index))
        assert.strictEqual(yield* equip(code, true, later), GameCode.Ok);
      assert.strictEqual(yield* equip(1011, true, later), GameCode.TooManyBackgrounds);
      assert.strictEqual(yield* equip(WALLPAPER, false, later), GameCode.Ok);
      assert.strictEqual(yield* equip(1011, true, later), GameCode.Ok);
    }),
  );

  it.effect("become diamonds if the player has them already", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("JinSoul");
      const wallpaper: Prize = { kind: "background", code: WALLPAPER };
      const pictures: Prize = { kind: "profile_set", code: PROFILE_SET };
      yield* give(player, wallpaper, pictures);
      const { diamonds } = yield* getPlayer(player.id);

      const { result, invoke } = yield* give(player, wallpaper);
      assert.deepStrictEqual(
        result.map(({ tag, item, quantity }) => ({ tag, item, quantity })),
        [{ tag: "duplicateItemReward", item: 9, quantity: 400 }],
      );
      assert.deepStrictEqual(invoke, [{ method: "duplidateBg", params: [WALLPAPER] }]);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, diamonds + 400);

      // Other diamonds in the same reply keep their own tag
      const both = yield* give(player, pictures, {
        kind: "currency",
        currency: "diamond",
        quantity: 5,
      });
      assert.deepStrictEqual(
        both.result.map(({ tag, quantity }) => [tag, quantity]),
        [
          ["duplicateItemReward", 60],
          ["missionReward", 5],
        ],
      );
      assert.deepStrictEqual(both.invoke, [{ method: "duplidateProfile", params: PICTURES }]);
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, diamonds + 465);
    }),
  );
});

layer(TestApp)("A choice between cards", (it) => {
  const choice: Prize = { kind: "card_choice", selector: LIMITED_PRISM_R };
  const Offer = Schema.fromJsonString(
    Schema.Struct({
      grade: Schema.Int,
      cardList: Schema.Array(Schema.String),
      itemCode: Schema.Int,
    }),
  );
  const pick = (player: TestPlayer, id: number | undefined, card: number) =>
    player.call("PostBox.takeAttachmentSelectItem", id, card, true);

  it.effect("stays in the mailbox until the player has picked one", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Choerry");
      const { result } = yield* give(player, choice);
      assert.deepStrictEqual(result, [
        {
          tag: "missionReward",
          item: 95,
          quantity: 1,
          context: [],
          providableItemCode: LIMITED_PRISM_R,
        },
      ]);
      const [message] = yield* messagesOf(player);
      const id = message?.objectID;
      assert.deepInclude(message, { provideItem: 95, subject: "Locale@181710005" });

      // Taking everything leaves it alone, and so does looking at the cards
      const all = player.call("PostBox.takeAttachmentAll");
      assert.deepStrictEqual(yield* resultOf(all, RewardList), []);
      for (const _ of [1, 2]) {
        const { code, result: rewards, invoke } = yield* take(player, id);
        assert.strictEqual(code, GameCode.Ok);
        // A reward here would open a popup that says to look in the mailbox
        assert.deepStrictEqual(rewards, []);
        const [push] = invoke;
        assert.strictEqual(push?.method, "eventSelectCard");
        assert.deepStrictEqual(yield* Schema.decodeUnknownEffect(Offer)(push?.params[0]), {
          grade: GRADE.R,
          cardList: PRISM_CARDS.map(String),
          itemCode: LIMITED_PRISM_R,
        });
      }

      // A regular card, a normal one of a limited theme, and one that does not exist
      for (const card of [1101, 7201, 999_999])
        assert.strictEqual(yield* codeOf(pick(player, id, card)), GameCode.Generic);
      assert.strictEqual((yield* ownedCards(player)).length, 11);

      const picks = yield* Effect.all(
        [7302, 7302, 7202].map((card) => codeOf(pick(player, id, card))),
      );
      assert.deepStrictEqual(picks, [GameCode.Ok, GameCode.MessageGone, GameCode.MessageGone]);
      const cards = yield* ownedCards(player);
      assert.strictEqual(cards.length, 12);
      assert.deepInclude(cards, { cardID: 7302, grade: GRADE.R, isPrism: true });
      assert.deepStrictEqual(yield* messagesOf(player), []);
    }),
  );

  it.effect("needs room for the card, and a message that offers one", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Yves");
      yield* send(player, { kind: "currency", currency: "diamond", quantity: 1 });
      const [diamond] = yield* messagesOf(player);
      assert.strictEqual(yield* codeOf(pick(player, diamond?.objectID, 7202)), GameCode.Generic);

      yield* fillInventory(player);
      yield* give(player, choice);
      const [message] = yield* messagesOf(player);
      for (const full of [take(player, message?.objectID), pick(player, message?.objectID, 7202)])
        assert.strictEqual(yield* codeOf(full), GameCode.InventoryFull);
      const thief = yield* newPlayer("Thief");
      assert.strictEqual(yield* codeOf(pick(thief, message?.objectID, 7202)), GameCode.MessageGone);
      yield* player.call("Store.buyInvenExpand");
      assert.strictEqual(yield* codeOf(pick(player, message?.objectID, 7202)), GameCode.Ok);
    }),
  );
});
