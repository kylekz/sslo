import { Clock, DateTime, Effect, Option, Schema } from "effect";
import { Attendance } from "../attendance/Attendance.ts";
import { Calendars } from "../attendance/Calendars.ts";
import { Cards, inventoryLimit, leaderView } from "../cards/Cards.ts";
import { Wallet } from "../economy/Wallet.ts";
import {
  LockedPlayer,
  playerCall,
  playerTransaction,
  publicCall,
  reply,
} from "../game/GameCall.ts";
import { GameCode, GameError } from "../game/GameError.ts";
import { push } from "../game/Pushes.ts";
import { Memberships } from "../identity/Memberships.ts";
import { AccountLinks } from "./AccountLinks.ts";
import { type Player, Players } from "./Players.ts";
import { playerView } from "./PlayerView.ts";
import { Sessions } from "./Sessions.ts";
import { SignUp } from "./SignUp.ts";

const GUEST_PROVIDER = 0;

const guestView = ({ guestId, secret }: { readonly guestId: string; readonly secret: string }) => ({
  provider: GUEST_PROVIDER,
  userID: guestId,
  localPassword: secret,
});

const noSignUpReward = () =>
  Effect.fail(new GameError({ code: GameCode.NoSignUpReward, reason: "there is no such reward" }));

/** Makes the client continue counting from the last play time reward instead of from zero. */
const PLAY_TIME_REACHED = 2;

/** Opens a session for a player whose login was checked. Callers must hold the player's row. */
const logIn = Effect.fnUntraced(function* (locked: Player, device: number) {
  const { id, nickname, createdAt } = locked;
  if (nickname === null) {
    return yield* new GameError({
      code: GameCode.PlayerNotNamed,
      reason: "sign-up is not finished",
    });
  }
  const attendance = yield* Attendance;
  // The lobby then asks for the gift of the day by itself
  if (yield* (yield* Calendars).comeBack(locked)) yield* push("comebackAttendanceAvailable");
  yield* (yield* Players).update(id, { lastLoginAt: yield* DateTime.nowAsDate });
  const player = yield* (yield* Wallet).refillHeadphones(id);
  yield* attendance.startDay(id);
  const token = yield* (yield* Sessions).open(id);
  const leader = (yield* (yield* Cards).list(id)).find((card) => card.id === player.leaderCardId);
  const playTime = yield* attendance.reachedPlayTime(id);
  const result = {
    specialUserCode: 0,
    nickname,
    authObjectID: id,
    createdAt: createdAt.getTime(),
    userType: 1,
    playTimeTakeable: playTime,
    playTimeStatus: playTime > 0 ? PLAY_TIME_REACHED : 0,
    user: playerView(player, {
      device,
      leaderCard: leaderView(leader ?? null),
      cardLimit: inventoryLimit(player),
      now: yield* Clock.currentTimeMillis,
    }),
  };
  // The client sends this token with every later call
  return reply(result, { method: "refreshAccessToken", params: [token] });
});

const findMember = Effect.fnUntraced(function* (token: string) {
  const member = yield* (yield* Memberships).findByAccessToken(token);
  if (Option.isSome(member)) return member.value;
  return yield* new GameError({
    code: GameCode.MemberTokenExpired,
    reason: "the account service token is not valid",
  });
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
      return reply({ userObjectID: guest.playerId, ...guestView(guest) });
    }),
  ),

  publicCall(
    "Account.createAccount",
    [...guestLogin, Schema.String, Schema.Int],
    Effect.fnUntraced(function* ([, guestId, secret, nickname, language]) {
      const players = yield* Players;
      const signUp = yield* SignUp;
      const { id } = yield* players.findGuest(guestId, secret);
      yield* players.exclusively(id, (player) => signUp.finish(player, nickname, language));
      return reply();
    }),
  ),

  publicCall(
    "Account.login",
    [...guestLogin, Schema.Int],
    Effect.fnUntraced(function* ([, guestId, secret, device]) {
      const players = yield* Players;
      const links = yield* AccountLinks;
      const { id } = yield* players.findGuest(guestId, secret);
      return yield* players.exclusively(id, (player) =>
        Effect.andThen(links.guestLoggedIn(player, guestId, secret), logIn(player, device)),
      );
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
      const signUp = yield* SignUp;
      const links = yield* AccountLinks;
      const member = yield* findMember(token);
      const { id } = yield* players.findGuest(guestId, secret);
      yield* players.exclusively(id, (player) =>
        Effect.andThen(signUp.finish(player, nickname, language), links.link(player, member)),
      );
      return reply();
    }),
  ),

  publicCall(
    "Account.loginSNS",
    [...memberLogin, Schema.Int],
    Effect.fnUntraced(function* ([, token, device]) {
      const { id: memberId, playerId } = yield* findMember(token);
      if (playerId === null) {
        return yield* new GameError({
          code: GameCode.PlayerNotNamed,
          reason: "no game account yet",
        });
      }
      const links = yield* AccountLinks;
      return yield* (yield* Players).exclusively(playerId, (player) =>
        Effect.andThen(links.memberLoggedIn(player, memberId), logIn(player, device)),
      );
    }),
  ),

  /** The client confirms the token it was just given, before it has read who it belongs to. */
  publicCall("Account.applyAccessToken", [], () => Effect.succeed(reply())),

  /** Turns the guest who is playing into a member. */
  playerTransaction(
    "Account.conversion",
    [...memberLogin],
    Effect.fnUntraced(function* ([, token]) {
      yield* (yield* AccountLinks).link(yield* LockedPlayer, yield* findMember(token));
      return reply();
    }),
  ),
  /** The client only saves its new login once this succeeds. */
  playerCall("Account.checkDalcomSSOReward", [], () => Effect.succeed(reply({ enable_reward: 0 }))),
  playerTransaction(
    "Account.disconnectDalcomSSO",
    [Schema.String],
    Effect.fnUntraced(function* ([token]) {
      const member = yield* (yield* Memberships).findByAccessToken(token);
      const links = yield* AccountLinks;
      return reply(guestView(yield* links.disconnect(yield* LockedPlayer, member)));
    }),
  ),
  playerTransaction(
    "Account.leave",
    [...guestLogin],
    Effect.fnUntraced(function* ([, guestId, secret]) {
      yield* (yield* AccountLinks).leave(yield* LockedPlayer, guestId, secret);
      return reply();
    }),
  ),
  playerCall("Account.requestReward", [], noSignUpReward),
  playerCall("Account.checkQRCodeCouponUseAndProvide", [], noSignUpReward),
];
