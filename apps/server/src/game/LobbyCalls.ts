import { Effect } from "effect";
import { News } from "../news/News.ts";
import { playerCall, reply } from "./GameCall.ts";
import { GameCode, GameError } from "./GameError.ts";

/** The places the game showed ads. The mailbox does not open unless its place is in the list. */
const AD_PLACES = Array.from({ length: 9 }, (_, index) => ({
  code: index + 1,
  isEnable: false,
  dateTime: 0,
  coolTimeHour: 0,
}));

/** What else the lobby asks for. Most has nothing to show, but the client stops if one of the calls fails. */
export const lobbyCalls = [
  playerCall("Promotion.getAdminInfo", [], () => Effect.succeed(reply(AD_PLACES))),
  playerCall("Promotion.provideAdminReward", [], () =>
    Effect.fail(new GameError({ code: GameCode.AdsUnavailable, reason: "ads are off" })),
  ),
  /** Without a banner, the lobby shows an empty white box. */
  playerCall(
    "Promotion.getNewsData",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* News).list);
    }),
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
