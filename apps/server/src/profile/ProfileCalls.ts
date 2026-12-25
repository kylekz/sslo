import { Effect, Schema } from "effect";
import {
  CurrentPlayer,
  LockedPlayer,
  playerCall,
  playerTransaction,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Players } from "../players/Players.ts";
import { WordFilter } from "../players/WordFilter.ts";
import { Profile } from "./Profile.ts";
import { Statistics } from "./Statistics.ts";

export const profileCalls = [
  /** Also used to look at another player's profile. */
  playerCall(
    "Account.getMyInfo",
    [Schema.Int],
    Effect.fnUntraced(function* ([id]) {
      return reply(yield* (yield* Profile).view(yield* (yield* Players).find(id)));
    }),
  ),
  playerTransaction(
    "Account.changeMyInfo",
    [Schema.Int, Schema.Int, Schema.NullOr(Schema.String)],
    Effect.fnUntraced(function* ([part, value, text]) {
      yield* (yield* Profile).change(yield* LockedPlayer, part, value, text);
      return reply();
    }),
  ),

  /** Also used to look at another player's profile. */
  playerCall(
    "Account.getStatistics",
    [Schema.Int],
    Effect.fnUntraced(function* ([id]) {
      return reply(yield* (yield* Statistics).list(id));
    }),
  ),
  /** The game sends what it worked out by itself, and shows its own numbers whatever we answer. */
  playerCall("Account.setStatistics", [], () => Effect.succeed(reply())),

  playerCall(
    "Account.isValidNickname",
    [Schema.String],
    Effect.fnUntraced(function* ([nickname]) {
      yield* (yield* WordFilter).checkNickname(nickname);
      const isTaken = yield* (yield* Players).isNicknameTaken(nickname, (yield* CurrentPlayer).id);
      return isTaken
        ? yield* new GameError({ code: GameCode.NicknameTaken, reason: "nickname in use" })
        : reply();
    }),
  ),
  playerTransaction(
    "Account.changeNickname",
    [Schema.String],
    Effect.fnUntraced(function* ([nickname]) {
      yield* (yield* Profile).rename(yield* LockedPlayer, nickname);
      return reply();
    }),
  ),

  playerTransaction(
    "Account.changeProfileImage",
    [Schema.Int],
    Effect.fnUntraced(function* ([code]) {
      yield* (yield* Profile).setPicture(yield* LockedPlayer, code);
      return reply();
    }),
  ),
  /** The game keeps all pictures locked that are not free and not in this list. */
  playerCall(
    "Account.getBuyProfileImage",
    [],
    Effect.fnUntraced(function* () {
      return reply(yield* (yield* Profile).pictures((yield* CurrentPlayer).id));
    }),
  ),

  playerCall(
    "Account.getMyLobbyBgList",
    [],
    Effect.fnUntraced(function* () {
      const codes = yield* (yield* Profile).backgrounds((yield* CurrentPlayer).id);
      return reply(Array.from(codes, (bgCode) => ({ bgCode })));
    }),
  ),
  playerTransaction(
    "Account.changeLobbyBgList",
    [Schema.Int, Schema.Boolean],
    Effect.fnUntraced(function* ([code, isEquipped]) {
      const player = yield* LockedPlayer;
      const others = player.equippedBackgrounds.filter((equipped) => equipped !== code);
      yield* (yield* Profile).setBackgrounds(player, isEquipped ? [...others, code] : others);
      return reply();
    }),
  ),
  playerTransaction(
    "Account.changeMyLobbyBg",
    [Schema.Int],
    Effect.fnUntraced(function* ([code]) {
      yield* (yield* Profile).setBackgrounds(yield* LockedPlayer, [code]);
      return reply();
    }),
  ),

  playerCall(
    "Account.searchUser",
    [Schema.String.check(Schema.isMinLength(2), Schema.isMaxLength(12))],
    Effect.fnUntraced(function* ([start]) {
      const found = yield* (yield* Players).search(start);
      return reply(
        found.map(({ id, profilePicture, nickname }) => ({
          objectID: id,
          profileImage: profilePicture,
          leagueWeeklyID: null,
          nickname,
        })),
      );
    }),
  ),

  playerCall(
    "Account.changeLanguage",
    [Schema.Int],
    Effect.fnUntraced(function* ([language]) {
      yield* (yield* Players).update((yield* CurrentPlayer).id, { language });
      return reply();
    }),
  ),
];
