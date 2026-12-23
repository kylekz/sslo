import { z } from "zod";
import { createGuest, findByCredentials, isNicknameTaken, setLanguage, setProfile, type Account } from "../accounts";
import { Code, fail, ok, route, type Handlers } from "../protocol";

const GUEST_PROVIDER = 0;
const ANDROID = 2;

/** Any positive step tells the client that the lobby tutorial is finished. */
const TUTORIAL_DONE = 1;

function player(account: Account) {
  return {
    objectID: account.id,
    profileImage: null,
    leaderCard: null,
    device: ANDROID,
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

const credentials = [z.number(), z.string(), z.string()] as const;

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

  "Account.login": route(z.tuple([...credentials]).rest(z.unknown()), ([, userId, secret]) => {
    const guest = findByCredentials(userId, secret);
    if (guest === null) return fail(Code.UnknownCredentials);
    if (guest.nickname === null) return fail(Code.UserNotFound);
    return ok({
      specialUserCode: 0,
      nickname: guest.nickname,
      authObjectID: guest.id,
      createdAt: guest.createdAt,
      userType: 1,
      playTimeTakeable: 0,
      playTimeStatus: 0,
      user: player(guest),
    });
  }),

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
