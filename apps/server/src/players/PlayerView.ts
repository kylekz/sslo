import type { Player } from "./Players.ts";

/** The player object of a login reply. The client uses these names, and keeps its own copy of the balances. */
export const playerView = (player: Player, device: number) => ({
  objectID: player.id,
  profileImage: null,
  leaderCard: null,
  device,
  language: player.language,
  /** Any positive step tells the client that the lobby tutorial is finished. */
  tutorialStep: 1,
  cardInvenExpandCount: 0,
  maxCardInvenCount: 200,
  diamond: player.diamondPaid,
  freeDiamond: player.diamondFree,
  rhythmPoint: player.rhythmPointPaid,
  freeRhythmPoint: player.rhythmPointFree,
  headphone: player.headphonePaid,
  freeHeadphone: player.headphoneFree,
  nicknameChanger: 0,
  lastHeadphoneCharge: player.headphoneChargedAt.getTime(),
  dalcomCoin: 0,
  freeDalcomCoin: 0,
  themeChanger: 0,
  myLobbyBg: null,
  lastLogin: Date.now(),
  artistPack: null,
  equipedLobbyBgList: [],
});
