import { z } from "zod";
import { attendedDays, recordAttendance } from "../attendance";
import { ok, route, type Handlers } from "../protocol";

const playerCall = z.tuple([z.number()]).rest(z.unknown());

/** The client models each day or reward as its own numbered flag, such as day1 to day31. */
function flags(prefix: string, count: number): Record<string, false> {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [`${prefix}${index + 1}`, false]));
}

/** Screens reachable from the lobby. Only attendance is saved so far, the rest looks like a fresh account. */
export const lobby: Handlers = {
  "Attendance.getAttendanceInfo": route(playerCall, ([id]) => {
    const days = attendedDays(id);
    const attended = Object.fromEntries(days.map((day) => [`day${day}`, true]));
    return ok({ ...flags("day", 31), ...attended, consecutiveCount: days.length, replenishmentCount: 0 });
  }),
  "Attendance.getPlayTimeAttendanceInfo": () => ok({ ...flags("isTakeReward", 6), createdAt: Date.now() }),
  "Attendance.getNewAndComebackAttendanceInfo": () => ok([]),
  "Attendance.checkEventAttendanceInfo": () => ok([]),
  /** The client shows the reward popup again until today counts as attended. */
  "Attendance.checkAttendance": route(playerCall, ([id]) => {
    recordAttendance(id);
    return ok([]);
  }),

  "Promotion.getAdminInfo": () => ok([]),
  "Promotion.getGMEventInfo": () => ok({ gmEventList: [], version: 0 }),
  "Promotion.getNewsData": () => ok([]),
  "PostBox.getMessageList": () => ok([]),
  "PostBox.pullNoticeMessage": () => ok({ simpleNotice: [], version: 0 }),

  "Account.getMyLobbyBgList": () => ok([]),
  "Account.getStatistics": () => ok([]),
  "Account.savePlayTime": () => ok(),

  "LeagueWeekly.takeLeagueGiftAll": () => ok([]),
  "LeagueWeekly.getReward": () => ok({ leagueClass: 0, updateClass: 0, jumpedClass: 0, reward: [], ranking: [] }),
  "Arena.getArenaData": () =>
    ok({
      scoreList: [],
      scoreUpdateTime: null,
      isAvailableArena: false,
      arenaEndAt: null,
      lastLeagueTotalScore: null,
      lastLeagueClass: null,
      lastLeagueRank: null,
    }),
  "Arena.getDailyMic": () => ok({ mic: 0, freeMic: 0, count: 0 }),
  "Game.getFavorites": () =>
    ok({
      code: 0,
      favoriteMusics: [],
      favoriteGroups: [],
      playCount: [],
      oftenPlayGroups: [],
      oftenPlayMusics: [],
      worldOftenPlayCount: [],
      worldFavoriteCount: [],
    }),
  "Store.getMembership": () => ok([]),
  "Store.getLimitedBuyCount": () => ok([]),
};
