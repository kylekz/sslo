import { Effect, Option, Schema } from "effect";
import { publicCall, reply } from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { Memberships } from "../identity/Memberships.ts";
import { Players, type Player } from "./Players.ts";
import { playerView } from "./PlayerView.ts";
import { Sessions } from "./Sessions.ts";

const GUEST_PROVIDER = 0;

const Nickname = Schema.Trim.check(Schema.isBetweenCodePoints(2, 12), Schema.isPattern(/^[\p{L}\p{N}]+$/u));

/** Allows letters and digits of any alphabet. The client applies its own list of characters and blocked words. */
const checkNickname = (nickname: string) =>
  Effect.mapError(
    Schema.decodeUnknownEffect(Nickname)(nickname),
    () => new GameError({ code: GameCode.NicknameNotAllowed, reason: "nickname has the wrong length or characters" }),
  );

const loggedIn = Effect.fnUntraced(function* (player: Player, device: number) {
  if (player.nickname === null) {
    return yield* new GameError({ code: GameCode.PlayerNotNamed, reason: "sign-up is not finished" });
  }
  const token = yield* (yield* Sessions).open(player.id);
  const result = {
    specialUserCode: 0,
    nickname: player.nickname,
    authObjectID: player.id,
    createdAt: player.createdAt.getTime(),
    userType: 1,
    playTimeTakeable: 0,
    playTimeStatus: 0,
    user: playerView(player, device),
  };
  // The client sends this token with every later call
  return reply(result, { method: "refreshAccessToken", params: [token] });
});

const findMember = Effect.fnUntraced(function* (token: string) {
  const member = yield* (yield* Memberships).findByAccessToken(token);
  if (Option.isSome(member)) return member.value;
  return yield* new GameError({ code: GameCode.UnknownCredentials, reason: "the account service token is not valid" });
});

const guestLogin = [Schema.Int, Schema.String, Schema.String] as const;

/** Which outside service signed the player in, and the token it gave them. Dalcom ID is the only one we stand in for. */
const memberLogin = [Schema.Int, Schema.String] as const;

export const accountCalls = [
  publicCall(
    "Account.createAuthentication",
    [],
    Effect.fnUntraced(function* () {
      const guest = yield* (yield* Players).createGuest();
      return reply({
        userObjectID: guest.playerId,
        provider: GUEST_PROVIDER,
        userID: guest.guestId,
        localPassword: guest.secret,
      });
    }),
  ),

  publicCall(
    "Account.createAccount",
    [...guestLogin, Schema.String, Schema.Int],
    Effect.fnUntraced(function* ([, guestId, secret, nickname, language]) {
      const players = yield* Players;
      const player = yield* players.findGuest(guestId, secret);
      yield* players.setNickname(player.id, yield* checkNickname(nickname));
      yield* players.setLanguage(player.id, language);
      return reply();
    }),
  ),

  publicCall(
    "Account.login",
    [...guestLogin, Schema.Int],
    Effect.fnUntraced(function* ([, guestId, secret, device]) {
      return yield* loggedIn(yield* (yield* Players).findGuest(guestId, secret), device);
    }),
  ),

  /** Tells the client whether to log in or to ask for a nickname first. */
  publicCall(
    "Account.checkSNS",
    memberLogin,
    Effect.fnUntraced(function* ([, token]) {
      const member = yield* findMember(token);
      return reply({ isSigned: member.playerId !== null });
    }),
  ),

  /** Names the guest account the client just created and ties it to the signed-in member. */
  publicCall(
    "Account.createSNSAccount",
    [...guestLogin, ...memberLogin, Schema.String, Schema.Int],
    Effect.fnUntraced(function* ([, guestId, secret, , token, nickname, language]) {
      const players = yield* Players;
      const member = yield* findMember(token);
      const player = yield* players.findGuest(guestId, secret);
      yield* players.setNickname(player.id, yield* checkNickname(nickname));
      yield* players.setLanguage(player.id, language);
      yield* (yield* Memberships).linkPlayer(member.id, player.id);
      return reply();
    }),
  ),

  publicCall(
    "Account.loginSNS",
    [...memberLogin, Schema.Int],
    Effect.fnUntraced(function* ([, token, device]) {
      const { playerId } = yield* findMember(token);
      if (playerId === null) {
        return yield* new GameError({ code: GameCode.PlayerNotNamed, reason: "no game account yet" });
      }
      return yield* loggedIn(yield* (yield* Players).get(playerId), device);
    }),
  ),

  /** The client confirms the token it was just given, before it has read who it belongs to. */
  publicCall("Account.applyAccessToken", [], () => Effect.succeed(reply())),
];
