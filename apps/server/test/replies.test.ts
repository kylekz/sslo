import { assert, layer } from "@effect/vitest";
import { gameCodeOf } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { packOffers, passOffers } from "@sslo/content/offers";
import type { Bundle } from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { monthlyScores } from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { Effect, Ref, Schema } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import type { Invoke } from "../src/game/GameCall.ts";
import { GameCode } from "../src/game/GameError.ts";
import type { GameResponse } from "../src/game/GameServer.ts";
import { Pushes } from "../src/game/Pushes.ts";
import { gameCalls } from "../src/gameCalls.ts";
import { Memberships } from "../src/identity/Memberships.ts";
import { Mailbox } from "../src/mail/Mailbox.ts";
import { SURE_POWER_UP } from "./CatalogTest.ts";
import { LoadedDice } from "./LoadedDice.ts";
import {
  CANDLES,
  ORIGINAL_CATALOG,
  PLAY_CALENDAR,
  PLAY_MISSIONS,
  PLAY_PASS,
  publish,
  wallpaper,
} from "./originalCatalog.ts";
import {
  call,
  createGuest,
  login,
  newPlayer,
  Outbox,
  playerFrom,
  resultOf,
  setPlayer,
  TestApp,
} from "./TestApp.ts";

const DALCOM_ID = 3;
const PASSWORD = "Correct-horse1";

/** Limited packs are on sale from the first day, and an event is on. */
const RUN = {
  id: 1,
  kind: "collecting",
  event: CANDLES.code,
  startsAt: "1970-01-01T00:00",
  endsAt: "1970-02-01T00:00",
} as const;
const CONTENT = {
  ...ORIGINAL_CONTENT,
  themes: [{ id: 1, release: 7002, startsOn: "1970-01-01", endsOn: "1970-02-01" }],
  lastThemeId: 1,
  events: [RUN, { ...RUN, id: 2, kind: "missions", event: PLAY_MISSIONS.code }],
  lastEventId: 2,
} satisfies GameContent;
const [TEN = 0, ONE = 0] = packOffers(CONTENT).map(({ code }) => code);

const PRICE = { currency: "diamond", amount: 100 } as const;
const WALLPAPER = 10_001;
const BUNDLE: Bundle = {
  code: 20_001,
  name: { english: "HEAT Set", korean: null },
  text: { english: "All of it!", korean: null },
  picture: "/offer.png",
  price: PRICE,
  contents: [
    { kind: "background", code: WALLPAPER },
    { kind: "profile_set", code: 25_005 },
  ],
  startsAt: RUN.startsAt,
  endsAt: RUN.endsAt,
};

/** A star pass, a wallpaper for sale and an offer, which only the last player of the test gets to see. */
const PASS_RUN = { ...RUN, id: 3, kind: "star_pass", event: PLAY_PASS.code } as const;
const WITH_PASS = {
  content: { ...CONTENT, events: [PASS_RUN], lastEventId: 3 },
  catalog: {
    ...ORIGINAL_CATALOG,
    events: [PLAY_PASS],
    wallpapers: [
      ...ORIGINAL_CATALOG.wallpapers,
      wallpaper(WALLPAPER, { kind: "sale", price: PRICE, startsAt: null, endsAt: null }),
    ],
    bundles: [BUNDLE],
  },
} satisfies { content: GameContent; catalog: typeof ORIGINAL_CATALOG };

/** All calendars and a banner, for a player who comes back after a long time. */
const CALENDAR_RUN = {
  ...RUN,
  id: 4,
  kind: "calendar",
  event: PLAY_CALENDAR.code,
  endsAt: "1970-06-01T00:00",
} as const;
const WITH_CALENDARS = {
  content: {
    ...ORIGINAL_CONTENT,
    events: [CALENDAR_RUN],
    lastEventId: 4,
    welcome: { ...ORIGINAL_CONTENT.welcome, isOn: true },
    comeback: { ...ORIGINAL_CONTENT.comeback, isOn: true },
  },
  catalog: {
    ...ORIGINAL_CATALOG,
    events: [PLAY_CALENDAR],
    news: [
      {
        code: 1,
        name: "Play Attendance",
        picture: "/news.png",
        eventPicture: "/news_event.png",
        language: "others",
        link: { kind: "event", run: CALENDAR_RUN.id },
        times: { kind: "event" },
      },
    ],
  },
} satisfies { content: GameContent; catalog: typeof ORIGINAL_CATALOG };

/** Calls for things that have ended, cost real money or are for development. The client has to be able to live with it. */
const ALWAYS_REFUSED = [
  "Account.buyProfileImage",
  "Account.checkQRCodeCouponUseAndProvide",
  "Account.requestReward",
  "Game.provideRewardAgain",
  "Promotion.provideAdminReward",
  "Store.buyMyStore",
  "Store.getMyStoreInfo",
  "Test.grantCard",
  "Test.grantDiamonds",
];

/** Secrets are different every time, and so are the few times that come from the database. */
const withoutSecrets = (reply: GameResponse) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(
    JSON.stringify(reply)
      .replaceAll(/"(?:[\w-]{43}|[0-9a-f]{8}-[0-9a-f-]{27})"/g, '"<secret>"')
      .replaceAll(/\b1[6-9]\d{11}\b/g, '"<now>"'),
  );

const Objects = Schema.Array(Schema.Struct({ objectID: Schema.Int }));
const Play = Schema.Struct({ musicID: Schema.Int });

layer(TestApp)("Replies", (it) => {
  /**
   * The client stops or waits forever if a field is missing or has another type, so this keeps every reply as it was when
   * the game was last tried with it. After a change on purpose, try the game, then run the tests with -u.
   */
  it.effect("have everything the client expects, for every call there is", () =>
    Effect.gen(function* () {
      const replies = new Map<string, Array<GameResponse>>();
      const listen = <E, R>(name: string, response: Effect.Effect<GameResponse, E, R>) =>
        Effect.map(response, (reply) => {
          replies.set(name, [...(replies.get(name) ?? []), reply]);
          return reply;
        });
      const ask = (name: string, ...params: ReadonlyArray<unknown>) =>
        listen(name, call(name, ...params));

      // Later publications would need the game's files
      yield* ask("Platform.checkAssetBundle", 0);
      yield* publish(CONTENT, { ...ORIGINAL_CATALOG, events: [CANDLES, PLAY_MISSIONS] });
      yield* LoadedDice.always(0);
      yield* newPlayer("Friend");

      yield* ask("Platform.getTimestamp");
      yield* ask("Platform.getRegion");
      yield* ask("Promotion.getNoticePopupData");
      yield* ask("Promotion.getGMEventInfo");
      yield* ask("Account.changeADID");
      yield* ask("Account.applyAccessToken");
      yield* ask("Store.getLimitedBuyCount");
      for (const { name } of gameCalls) if (/(Begin|Check)$/.test(name)) yield* ask(name);

      const guest = yield* createGuest;
      yield* listen("Account.createAuthentication", call("Account.createAuthentication"));
      const { userObjectID: id, userID, localPassword } = guest;
      yield* ask("Account.createAccount", 0, userID, localPassword, "HeeJin", 1, 2);
      yield* setPlayer(id, { diamonds: 10_000, rhythmPoints: 100_000, themeChangers: 1 });
      const session = yield* playerFrom(listen("Account.login", login(guest)), id);
      const say = (name: string, ...params: ReadonlyArray<unknown>) =>
        listen(name, session.call(name, ...params));

      // Everything the client asks for on its way to the lobby, and what it can open there
      for (const name of [
        ...ALWAYS_REFUSED,
        // Without a star pass
        "StarPass.getPassStatus",
        "StarPass.getMissionList",
        "Account.checkDalcomSSOReward",
        "Account.getBuyProfileImage",
        "Account.getMyLobbyBgList",
        "Account.getUserMusicContentsStatus",
        "Account.setStatistics",
        "Attendance.checkEventAttendanceInfo",
        "Attendance.getNewAndComebackAttendanceInfo",
        "Game.getStageStatus",
        "LeagueWeekly.takeLeagueGiftAll",
        "LiveThemeBook.getList",
        "Mission.getContentMissionList",
        "Mission.getEventMissionList",
        "PostBox.getMessageList",
        "PostBox.pullNoticeMessage",
        "Promotion.getAdminInfo",
        "Promotion.getNewsData",
        "StarLeague.getRank",
        "Store.getConsumableItemCount",
        "Store.getMembership",
        "Store.getPurchaseEvent",
        "Store.getStoreCardPackPoint",
        "Store.isAvailablePopupStore",
      ]) {
        yield* say(name);
      }

      yield* say("Attendance.checkAttendance");
      yield* say("Attendance.getAttendanceInfo");
      yield* TestClock.adjust("5 minutes");
      yield* say("Account.savePlayTime", 1);
      yield* say("Attendance.playtimeAttendance", 1, 1);
      yield* say("Attendance.getPlayTimeAttendanceInfo");

      const [leader] = yield* resultOf(say("CardInventory.getCardList"), Objects);
      for (const kind of ["stage", "rehearsalStage"]) {
        const { musicID } = yield* resultOf(say(`Game.${kind}Start`, 1, 0, 0, false), Play);
        yield* TestClock.adjust("60 seconds");
        const judgements = [900_000, 0, 0, 0, 100, 100] as const;
        const items = kind === "stage" ? 10 : 0;
        yield* say(`Game.${kind}Complete`, musicID, ...judgements, leader?.objectID, false, items);
      }
      yield* say("Game.getStageStatus");
      yield* say("Game.getMyRecords", 1, "1970");
      yield* say("Account.getStatistics", id);
      yield* say("Game.setFavorites", "[1]", "[1001]", "[]", "[]");
      yield* say("Game.getFavorites");

      const claimFrom = Effect.fnUntraced(function* (list: string) {
        const missions = yield* resultOf(
          say(list),
          Schema.Array(Schema.Struct({ progressId: Schema.Int, status: Schema.Int })),
        );
        const finished = missions.find(({ status }) => status === 1);
        yield* say("Mission.getMissionReward", finished?.progressId);
      });
      yield* claimFrom("Mission.getMissionList");

      yield* say("Store.buyHeadphone", 3);
      yield* say("Store.buyRhythmPoint", 0);
      yield* say("Store.buySpecialItem", 0);
      yield* say("Store.buyArtistPack", 21);
      yield* say("Store.getMyArtistPack");
      yield* say("Store.equipArtistPack", 7, true);
      yield* say("Store.buyInvenExpand");
      yield* say("Store.buyCardPack", 5);
      yield* claimFrom("Mission.getEventMissionList");
      yield* say("Store.checkDuplicateItem", 1, 1);
      yield* say("Store.buyRecommendItem", TEN, 0);
      yield* say("Store.buyRecommendItem", ONE, 0);
      yield* say("Store.getBuyCount");

      const cards = yield* Cards;
      const added = yield* cards.create(id, [
        { cardCode: 1001, grade: GRADE.C, level: 5 },
        { cardCode: 1001, grade: GRADE.C, level: 5 },
        { cardCode: 1001, grade: GRADE.C, level: 1 },
        { cardCode: SURE_POWER_UP, grade: GRADE.C, level: 1 },
        ...Array.from({ length: 3 }, () => ({ cardCode: 1002, grade: GRADE.C, level: 1 }) as const),
      ]);
      const [target, match, low, powerUp, ...spare] = added.map((card) => card.id);
      yield* say("CardInventory.upgrade", target, match, 1);
      yield* say("CardInventory.intensify", low, `[${powerUp}]`, 1, 1);
      yield* say("CardInventory.changeTheme", low);
      yield* say("CardInventory.equip", target);
      yield* say("CardInventory.unequip", target);
      yield* say("CardInventory.multiEquip", `[${target}]`);
      yield* say("CardInventory.multiUnequip", `[${target}]`);
      yield* say("CardInventory.lock", target, true);
      yield* say("CardInventory.multiLock", `[${target}]`, false);
      yield* say("CardInventory.sell", spare[0]);
      yield* say("CardInventory.sells", JSON.stringify(spare.slice(1)));

      yield* say("CardBook.getList", id);
      yield* say("CardBook.regist");
      yield* say("CardBook.getReward", 0, 0);
      yield* say("CardBook.setFavoriteGroup", "[1001]");
      yield* say("CardBook.getFavoriteGroup");

      yield* say("Account.isValidNickname", "Free");
      yield* say("Account.changeNickname", "HyunJin");
      yield* say("Account.changeProfileImage", 1001);
      yield* say("Account.changeMyLobbyBg", 1002);
      yield* say("Account.changeLobbyBgList", 1003, true);
      yield* say("Account.changeMyInfo", 2, target, null);
      yield* say("Account.changeMyInfo", 3, 1001, null);
      yield* say("Account.getMyInfo", id);
      yield* say("Account.searchUser", "Fri");
      yield* say("Account.changeLanguage", 1);

      yield* say("LeagueWeekly.getRank");
      yield* say("Game.getUserInfo", id);
      yield* TestClock.adjust("7 days");
      yield* say("LeagueWeekly.getReward");

      const mailbox = yield* Mailbox;
      const sendMail = (gift: Gift) =>
        mailbox
          .send(id, { gift, subject: "A gift", description: "For you" })
          .pipe(Effect.provideServiceEffect(Pushes, Ref.make<ReadonlyArray<Invoke>>([])));
      for (const quantity of [10, 20])
        yield* sendMail({ kind: "currency", currency: "diamond", quantity });
      const [message] = yield* resultOf(say("PostBox.getMessageList"), Objects);
      yield* say("PostBox.takeAttachment", message?.objectID);
      yield* say("PostBox.takeAttachmentAll");
      yield* say("PostBox.delete", 1);

      const limited = { kind: "limited" } as const;
      yield* sendMail({ kind: "background", code: 1012 });
      yield* sendMail({ kind: "profile_set", code: 25_005 });
      yield* sendMail({ kind: "power_ups", percent: 100, quantity: 2 });
      yield* sendMail({ kind: "pack", pack: "premium", pool: limited, size: 5 });
      yield* sendMail({
        kind: "single_cards",
        pool: limited,
        grade: GRADE.R,
        isPrism: true,
        quantity: 1,
      });
      yield* sendMail({ kind: "card_choice", selector: 30_055 });
      const gifts = yield* resultOf(say("PostBox.getMessageList"), Objects);
      for (const { objectID } of gifts) yield* say("PostBox.takeAttachment", objectID);
      const [choice] = gifts;
      yield* say("PostBox.takeAttachmentSelectItem", choice?.objectID, 7202, true);
      yield* say("Account.getMyLobbyBgList");
      yield* say("Account.getBuyProfileImage");
      yield* sendMail({ kind: "background", code: 1012 });
      yield* sendMail({ kind: "profile_set", code: 25_005 });
      yield* say("PostBox.takeAttachmentAll");

      const event = gameCodeOf(RUN);
      yield* say("Promotion.getCollectEventInfo", event);
      for (const box of [5, 6, 8]) yield* say("Promotion.playGotcha", event, box);
      yield* say("Promotion.getCollectEventInfo", event);

      // From guest to member and back, and then away
      const members = yield* Memberships;
      const newMember = Effect.fnUntraced(function* (username: string) {
        const email = `${username}@example.com`;
        yield* members.register(username, PASSWORD);
        yield* members.setEmail(yield* members.signIn(username, PASSWORD), email);
        yield* members.verifyEmail(email, /\d{6}/.exec((yield* Outbox.last).text)?.[0] ?? "");
        return (yield* members.issueTokens((yield* members.signIn(username, PASSWORD)).id)).access;
      });
      const token = yield* newMember("HeeJin01");
      yield* ask("Account.checkSNS", DALCOM_ID, token);
      yield* say("Account.conversion", DALCOM_ID, token);
      const member = yield* playerFrom(ask("Account.loginSNS", DALCOM_ID, token, 2, "3.12.4"), id);
      const GuestLogin = Schema.Struct({ userID: Schema.String, localPassword: Schema.String });
      const again = yield* resultOf(
        listen("Account.disconnectDalcomSSO", member.call("Account.disconnectDalcomSSO", token)),
        GuestLogin,
      );
      yield* listen(
        "Account.leave",
        member.call("Account.leave", 0, again.userID, again.localPassword),
      );
      const fresh = yield* createGuest;
      yield* ask(
        "Account.createSNSAccount",
        0,
        fresh.userID,
        fresh.localPassword,
        DALCOM_ID,
        yield* newMember("Yves0001"),
        "Yves",
        1,
        2,
      );

      yield* TestClock.adjust("1 minute");
      yield* publish(WITH_PASS.content, WITH_PASS.catalog);
      const fan = yield* newPlayer("Orbit");
      yield* setPlayer(fan.id, { diamonds: 10_000 });
      const pass = gameCodeOf(PASS_RUN);
      const [offer] = passOffers(WITH_PASS);
      const tell = (name: string, ...params: ReadonlyArray<unknown>) =>
        listen(name, fan.call(name, ...params));
      yield* tell("StarPass.getPassStatus");
      yield* tell("Attendance.checkAttendance");
      const [, attended] = yield* resultOf(
        tell("StarPass.getMissionList"),
        Schema.Array(Schema.Struct({ progressId: Schema.Int })),
      );
      yield* tell("StarPass.getMissionReward", attended?.progressId);
      yield* tell("StarPass.buyTier", 2, pass);
      yield* tell("StarPass.getTierReward", 1, false, pass);
      yield* tell("StarPass.getTierReward", 1, false, pass);
      yield* tell("Store.buyRecommendItem", offer?.code, 0);
      yield* tell("Store.buyLobbyBgItem", WALLPAPER);
      yield* tell("Store.checkDuplicateItem", 6, BUNDLE.code);
      yield* tell("Store.buyRecommendItem", BUNDLE.code, 0);
      yield* tell("Store.getBuyCount");
      yield* tell("StarPass.getTierRewardAll", pass);
      yield* tell("StarPass.getPassStatus");

      yield* TestClock.adjust("1 minute");
      yield* publish(WITH_CALENDARS.content, WITH_CALENDARS.catalog);
      const newcomer = yield* newPlayer("Vivi");
      const write = (name: string, ...params: ReadonlyArray<unknown>) =>
        listen(name, newcomer.call(name, ...params));
      const calendar = gameCodeOf(CALENDAR_RUN);
      yield* write("Promotion.getNewsData", 0);
      yield* write("Attendance.getNewAndComebackAttendanceInfo", 1, "[2]");
      yield* write("Attendance.newAndComebackAttendance", 1, 2, 1);
      yield* write("Attendance.checkEventAttendanceInfo", `[${calendar}]`);
      yield* write("Attendance.getEventAttendanceInfo", 0, calendar);
      yield* write("Attendance.newAndComebackAttendance", 0, calendar, 1);
      yield* write("Attendance.newAndComebackAttendance", 0, calendar, 1);
      yield* TestClock.adjust("40 days");
      const returning = yield* playerFrom(
        listen("Account.login", login(newcomer.guest)),
        newcomer.id,
      );
      yield* listen(
        "Attendance.comebackAttendanceGetAndTake",
        returning.call("Attendance.comebackAttendanceGetAndTake"),
      );
      yield* listen(
        "Attendance.newAndComebackAttendance",
        returning.call("Attendance.newAndComebackAttendance", 1, 2, 1),
      );

      // In a season of world records, and after a month with a reward
      yield* TestClock.setTime(Date.UTC(1971, 4, 10));
      const singer = yield* newPlayer("Chuu");
      const { db } = yield* Database;
      yield* db.insert(monthlyScores).values({
        playerId: singer.id,
        songCode: 1,
        month: 197_104,
        score: 3_500_000,
        difficulty: 2,
        stars: 3,
        deck: [{ cardId: 1, cardCode: 1001, grade: 0, level: 1, score: 10 }],
        updatedAt: new Date(Date.UTC(1971, 3, 10)),
      });
      for (const song of [1, 2])
        yield* listen("Game.getMyWorldRecords", singer.call("Game.getMyWorldRecords", song, 1));
      yield* listen("PostBox.getMessageList", singer.call("PostBox.getMessageList"));

      assert.deepStrictEqual(
        gameCalls.map(({ name }) => name).filter((name) => !replies.has(name)),
        [],
        "calls that this test never makes",
      );
      const refused = Array.from(replies)
        .filter(([, answers]) => !answers.some(({ code }) => code === GameCode.Ok))
        .map(([name]) => name)
        .filter((name) => !/(Begin|Check)$/.test(name));
      assert.deepStrictEqual(refused.toSorted(), ALWAYS_REFUSED);

      for (const [name, answers] of replies) {
        for (const reply of answers) {
          // oxlint-disable-next-line jest/no-standalone-expect -- the rule does not know it.effect
          expect(withoutSecrets(reply)).toMatchSnapshot(name);
        }
      }
    }).pipe(Effect.ensuring(LoadedDice.next())),
  );
});
