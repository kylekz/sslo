import { z } from "zod";
import { findById } from "../accounts";
import { Code, fail, ok, route, type Handlers } from "../protocol";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Everything the client loads around login. It makes these calls one by one and stops if any of them fails. */
export const session: Handlers = {
  "CardInventory.getCardList": () => ok([]),
  "LiveThemeBook.getList": () => ok({ liveThemeCards: [], liveThemeSounds: [], liveThemeGifs: [], liveThemeLeader: null }),
  "Game.getStageStatus": () => {
    const now = new Date();
    return ok({ musicList: [], challenge: null, yearMonth: now.getFullYear() * 100 + now.getMonth() + 1 });
  },
  "CardBook.getList": () => ok({ card: [], themePointList: [], cardRewardCode: 0, themeRewardCode: 0, totalBuff: 0 }),
  "CardBook.regist": () => ok([]),
  "CardBook.getFavoriteGroup": () => ok([]),

  /** The client looks for the player's own entry and stalls without it. */
  "LeagueWeekly.getRank": route(z.tuple([z.number()]).rest(z.unknown()), ([id]) =>
    ok({
      leagueClass: 0,
      lastWeekAverage: [],
      endAt: Date.now() + WEEK,
      ranking: [
        {
          objectID: id,
          specialUserCode: 0,
          nickname: findById(id).nickname,
          profileImage: null,
          level: 0,
          leaderCard: null,
          updatedAt: Date.now(),
          ...Object.fromEntries([1, 2, 3, 4, 5].flatMap((slot) => [[`music${slot}ID`, 0], [`score${slot}`, 0]])),
          isArenaMember: false,
        },
      ],
    }),
  ),
  "StarLeague.getRank": () =>
    ok({ yearWeek: 202_652, curDay: 1, rank: 0, totalScore: 0, rate: 0, isReceived: false, rankList: [] }),

  "Store.getPurchaseEvent": () => ok([]),
  "Store.getBuyCount": () => ok([]),
  "Store.getConsumableItemCount": () => ok([]),
  "Store.getStoreCardPackPoint": () => ok([]),
  "Store.getMyStoreInfo": () => fail(Code.NoActiveStore),
  "Store.getMyArtistPack": () => ok([]),

  "Promotion.getNoticePopupData": () => ok([]),
  "Promotion.getCollectEventInfo": () =>
    ok({ ticketCount: 0, normalCreatedAt: null, premiumCreatedAt: null, premiumTodayCount: 0 }),
  "Mission.getEventMissionList": () => ok([]),
  "Mission.getMissionList": () => ok([]),
  "Mission.getContentMissionList": () => ok([]),

  /** An empty list would leave the client waiting forever. */
  "StarPass.getPassStatus": () => fail(Code.NoActivePass),
};
