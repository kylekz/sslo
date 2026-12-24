import { Schema } from "effect";

/**
 * Codes the client understands. Most others are handed to the screen that made the call, which may ignore them and
 * wait forever, so anything unexpected has to use `Generic`, which always shows an error popup.
 */
export const GameCode = {
  Ok: 1000,
  Generic: -1000,
  /** The client logs in again and repeats the call. */
  SessionExpired: -3000,
  /** The client forgets its saved login. */
  UnknownCredentials: -3001,
  /** Shown as a nickname that does not fit, when a player deletes their account. */
  WrongAccount: -3002,
  LoggedInElsewhere: -3009,
  AlreadyLinked: -3104,
  /** The client renews its token at the account service and tries again. */
  MemberTokenExpired: -3119,
  /** No reward for signing up through a link or a printed code. */
  NoSignUpReward: -3120,
  /** The client says that something went wrong, and stays signed in with the ID. */
  NotDisconnected: -3125,
  NotEnoughDiamonds: -6001,
  NotEnoughRhythmPoints: -6004,
  /** The shop has nothing more to offer, such as inventory slots past the maximum. */
  ProductMissing: -6006,
  MessageGone: -6009,
  /** The client reloads the shop. */
  ProductUnavailable: -6007,
  /** A product with a limit, which the client then shows as sold out. */
  SoldOut: -6018,
  NoThemeChanger: -6032,
  InventoryFull: -7010,
  NoOtherTheme: -7013,
  AchievementLocked: -7019,
  /** The client says that the event is over, and closes the window with its boxes. */
  EventOver: -9008,
  /** The client believes in an event that is not running. It logs in again to find out. */
  EventMismatch: -9014,
  LeagueNotOver: -11001,
  /** The client goes on to the new league without showing a reward. */
  NoLeagueReward: -11002,
  AlreadyAttended: -12009,
  /** The client says that the calendar is over and its gifts are gone, and closes the window. */
  CalendarOver: -12010,
  /** The client loads its missions again. */
  MissionUnavailable: -13002,
  /** Also for a pass that is over. The client says so, and closes it. */
  NoStarPass: -15001,
  /** The client only draws the pass again. */
  PassRewardTaken: -15004,
  AdsUnavailable: -9007,
  NoDailyOffers: -6050,
  AlreadyOwned: -6056,
  NotOwned: -5110,
  /** The client says that no more wallpapers fit into the slideshow. */
  TooManyBackgrounds: -5111,
  MessageNotAllowed: -5116,
  NicknameTaken: -5000,
  NicknameNotAllowed: -5001,
  /** The client asks for a nickname. */
  PlayerNotNamed: -5002,
} as const;

export type GameCode = (typeof GameCode)[keyof typeof GameCode];

/** An expected refusal. The reason is for our logs, the client only sees the code. */
export class GameError extends Schema.TaggedError<GameError>()("GameError", {
  code: Schema.Int,
  reason: Schema.String,
}) {}

/** For everything no screen has its own message for. */
export const refuse = (reason: string) => new GameError({ code: GameCode.Generic, reason });
