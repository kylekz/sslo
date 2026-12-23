import { Effect } from "effect";
import { playerCall, reply } from "./GameCall.ts";
import { GameCode, GameError } from "./GameError.ts";

/** The places the game showed ads. The mailbox does not open unless its place is in the list. */
const AD_PLACES = Array.from({ length: 9 }, (_, index) => ({
  code: index + 1,
  isEnable: false,
  dateTime: 0,
  coolTimeHour: 0,
}));

/** Parts of the lobby that have nothing to show. The client still asks for them and stops if one of them fails. */
export const lobbyCalls = [
  playerCall("Promotion.getAdminInfo", [], () => Effect.succeed(reply(AD_PLACES))),
  playerCall("Promotion.provideAdminReward", [], () =>
    Effect.fail(new GameError({ code: GameCode.AdsUnavailable, reason: "ads are off" })),
  ),
  playerCall("Promotion.getNewsData", [], () => Effect.succeed(reply([]))),
  playerCall("Promotion.getCollectEventInfo", [], () =>
    Effect.succeed(
      reply({
        ticketCount: 0,
        normalCreatedAt: null,
        premiumCreatedAt: null,
        premiumTodayCount: 0,
      }),
    ),
  ),
  playerCall("LiveThemeBook.getList", [], () =>
    Effect.succeed(
      reply({ liveThemeCards: [], liveThemeSounds: [], liveThemeGifs: [], liveThemeLeader: null }),
    ),
  ),
  playerCall("Account.getUserMusicContentsStatus", [], () => Effect.succeed(reply([]))),
  /** An empty list shows zeros on the profile. */
  playerCall("Account.getStatistics", [], () => Effect.succeed(reply([]))),
  playerCall("Account.setStatistics", [], () => Effect.succeed(reply())),
];
