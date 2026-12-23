import type { Player } from "./Players.ts";

type Extras = {
  readonly device: number;
  readonly leaderCard: { readonly c: number; readonly g: number; readonly l: number } | null;
  readonly cardLimit: number;
  readonly now: number;
};

/**
 * The player object of a login reply. The client keeps its own copy of the balances. It splits them into bought and
 * free halves, and ours are always free because nothing is sold for real money.
 */
export const playerView = (player: Player, { device, leaderCard, cardLimit, now }: Extras) => ({
  objectID: player.id,
  profileImage: player.profilePicture,
  leaderCard,
  device,
  language: player.language,
  /** Any positive step tells the client that the lobby tutorial is finished. */
  tutorialStep: 1,
  cardInvenExpandCount: player.cardSlotsBought,
  maxCardInvenCount: cardLimit,
  diamond: 0,
  freeDiamond: player.diamonds,
  rhythmPoint: 0,
  freeRhythmPoint: player.rhythmPoints,
  headphone: 0,
  freeHeadphone: player.headphones,
  nicknameChanger: 0,
  lastHeadphoneCharge: player.headphoneChargedAt.getTime(),
  dalcomCoin: 0,
  freeDalcomCoin: 0,
  themeChanger: player.themeChangers,
  myLobbyBg: null,
  lastLogin: now,
  artistPack: player.equippedArtistPack,
  equipedLobbyBgList: player.equippedBackgrounds,
});
