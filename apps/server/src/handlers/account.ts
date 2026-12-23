import { z } from "zod";
import {
  createGuest,
  findByCredentials,
  findById,
  isNicknameTaken,
  setLanguage,
  setProfile,
  type Account,
} from "../accounts";
import { findByToken, linkAccount } from "../memberships";
import { Code, fail, ok, route, type GameResponse, type Handlers } from "../protocol";
import { openSession } from "../sessions";

const GUEST_PROVIDER = 0;

/** Any positive step tells the client that the lobby tutorial is finished. */
const TUTORIAL_DONE = 1;

function player(account: Account, device: number) {
  return {
    objectID: account.id,
    profileImage: null,
    leaderCard: null,
    device,
    language: account.language,
    tutorialStep: TUTORIAL_DONE,
    cardInvenExpandCount: 0,
    maxCardInvenCount: 200,
    diamond: 0,
    freeDiamond: 10_000,
    rhythmPoint: 0,
    freeRhythmPoint: 100_000,
    headphone: 0,
    freeHeadphone: 100,
    nicknameChanger: 0,
    lastHeadphoneCharge: Date.now(),
    dalcomCoin: 0,
    freeDalcomCoin: 0,
    themeChanger: 0,
    myLobbyBg: null,
    lastLogin: Date.now(),
    artistPack: null,
    equipedLobbyBgList: [],
  };
}

/** `device` is 1 for iOS and 2 for Android. */
function loggedIn(account: Account, device: number): GameResponse {
  if (account.nickname === null) return fail(Code.UserNotFound);
  const result = {
    specialUserCode: 0,
    nickname: account.nickname,
    authObjectID: account.id,
    createdAt: account.createdAt,
    userType: 1,
    playTimeTakeable: 0,
    playTimeStatus: 0,
    user: player(account, device),
  };
  // The client sends this token with every later call
  return ok(result, { method: "refreshAccessToken", params: [openSession(account.id)] });
}

const credentials = [z.number(), z.string(), z.string()] as const;

/** Which outside service signed the player in, and the token it gave them. Dalcom ID is the only one we stand in for. */
const signedIn = [z.number(), z.string()] as const;

export const account: Handlers = {
  "Account.createAuthentication": () => {
    const guest = createGuest();
    return ok({ userObjectID: guest.id, provider: GUEST_PROVIDER, userID: guest.userId, localPassword: guest.secret });
  },

  "Account.createAccount": route(
    z.tuple([...credentials, z.string(), z.number()]).rest(z.unknown()),
    ([, userId, secret, nickname, language]) => {
      const guest = findByCredentials(userId, secret);
      if (guest === null) return fail(Code.UnknownCredentials);
      if (isNicknameTaken(nickname)) return fail(Code.NicknameTaken);
      setProfile(guest.id, nickname, language);
      return ok();
    },
  ),

  "Account.login": route(z.tuple([...credentials, z.number()]).rest(z.unknown()), ([, userId, secret, device]) => {
    const guest = findByCredentials(userId, secret);
    return guest === null ? fail(Code.UnknownCredentials) : loggedIn(guest, device);
  }),

  /** Tells the client whether to log in or to ask for a nickname first. */
  "Account.checkSNS": route(z.tuple([...signedIn]), ([, token]) => {
    const member = findByToken(token, "access");
    return member === null ? fail(Code.UnknownCredentials) : ok({ isSigned: member.accountId !== null });
  }),

  /** Names the guest account the client just created and ties it to the signed-in player. */
  "Account.createSNSAccount": route(
    z.tuple([...credentials, ...signedIn, z.string(), z.number()]).rest(z.unknown()),
    ([, userId, secret, , token, nickname, language]) => {
      const guest = findByCredentials(userId, secret);
      const member = findByToken(token, "access");
      if (guest === null || member === null) return fail(Code.UnknownCredentials);
      if (isNicknameTaken(nickname)) return fail(Code.NicknameTaken);
      setProfile(guest.id, nickname, language);
      linkAccount(member.id, guest.id);
      return ok();
    },
  ),

  "Account.loginSNS": route(z.tuple([...signedIn, z.number()]).rest(z.unknown()), ([, token, device]) => {
    const member = findByToken(token, "access");
    if (member === null) return fail(Code.UnknownCredentials);
    return member.accountId === null ? fail(Code.UserNotFound) : loggedIn(findById(member.accountId), device);
  }),

  "Account.applyAccessToken": () => ok(),

  "Account.changeLanguage": route(z.tuple([z.number(), z.unknown(), z.number()]), ([id, , language]) => {
    setLanguage(id, language);
    return ok();
  }),

  "Account.isValidNickname": route(z.array(z.unknown()), (params) => {
    const nickname = z.string().parse(params.at(-1));
    return isNicknameTaken(nickname) ? fail(Code.NicknameTaken) : ok();
  }),

  "Account.changeADID": () => ok(),
  "Account.changeLobbyBgList": () => ok(),
  "Account.getBuyProfileImage": () => ok([]),
  "Account.getMyInfo": () => ok({}),
  "Account.getUserMusicContentsStatus": () => ok([]),
};
