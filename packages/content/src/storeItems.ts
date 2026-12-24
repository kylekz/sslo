import { Schema, Struct } from "effect";
import { KoreanMinute, momentOf } from "./koreanDays.ts";
import { BackgroundPrize, ProfileSetPrize } from "./prizes.ts";
import { EventText } from "./texts.ts";

/** Where a file is, below the address the game downloads its files from. */
const PicturePath = Schema.String;
const SoundPath = Schema.String;

const between = (minimum: number, maximum: number) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));

export const Price = Schema.Struct({
  currency: Schema.Literals(["diamond", "rhythm_point"]),
  amount: between(1, 10_000_000),
});
export type Price = typeof Price.Type;

const startsBeforeItEnds = Schema.makeFilter(
  ({ startsAt, endsAt }: { readonly startsAt: string | null; readonly endsAt: string | null }) =>
    startsAt === null || endsAt === null || startsAt < endsAt,
);

/** How players get a wallpaper. */
export const WallpaperAccess = Schema.Union([
  /** Everyone has it. */
  Schema.Struct({ kind: Schema.Literal("free") }),
  /** In the shop, and as a reward. Without a date, the sale has no beginning or no end. */
  Schema.Struct({
    kind: Schema.Literal("sale"),
    price: Price,
    startsAt: Schema.NullOr(KoreanMinute),
    endsAt: Schema.NullOr(KoreanMinute),
  }).check(startsBeforeItEnds),
  /** Only in events, star passes, missions, offers and gifts. */
  Schema.Struct({ kind: Schema.Literal("reward") }),
]);
export type WallpaperAccess = typeof WallpaperAccess.Type;

/** A picture behind the lobby. */
export const Wallpaper = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  /** The album that the shop lists it under. */
  group: Schema.Int,
  small: PicturePath,
  large: PicturePath,
  access: WallpaperAccess,
});
export type Wallpaper = typeof Wallpaper.Type;

/** Profile pictures that players only get together, with one for each member of an album or for some of them. */
export const ProfileSet = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  group: Schema.Int,
  pictures: Schema.Array(
    Schema.Struct({ code: Schema.Int, member: Schema.Int, picture: PicturePath }),
  ),
});
export type ProfileSet = typeof ProfileSet.Type;

/** The buttons that an artist pack can change into handwriting. */
export const HANDWRITING_BUTTONS = ["ready", "start", "selectMusic"] as const;

const buttons = <S extends Schema.Top>(path: S) => ({
  ready: path,
  start: path,
  selectMusic: path,
});

/** Pictures can only be missing while the game keeps its own buttons. */
export const Handwriting = Schema.Union([
  Schema.Struct({ isUsed: Schema.Literal(true), ...buttons(PicturePath) }),
  Schema.Struct({ isUsed: Schema.Literal(false), ...buttons(Schema.NullOr(PicturePath)) }),
]);
export type Handwriting = typeof Handwriting.Type;

/** The voice clips of an artist pack, named after when the game plays them. All original packs have one of each. */
export const NO_CLIPS = {
  preview: null,
  ready: null,
  start: null,
  ingame: null,
  miss: null,
  ultrarave: null,
  clear: null,
  gameover: null,
  retry: null,
  exit: null,
  powerUp: null,
  upgrade: null,
  shop: null,
  attendance: null,
  missionClear: null,
  challClear: null,
  challFailed: null,
  challGameover: null,
  challRetry: null,
} as const;
export const VOICE_CLIPS = Struct.keys(NO_CLIPS);
export type VoiceClip = (typeof VOICE_CLIPS)[number];

/** Where players hear each clip, in the words of the game's own texts. The preview is only in the shop. */
export const VOICE_PLACES = {
  ready: { english: "Ready button", korean: "레디 버튼" },
  start: { english: "Start button", korean: "스타트 버튼" },
  ingame: { english: "Game start", korean: "게임 시작" },
  miss: { english: "Missing a note", korean: "미스 판정" },
  ultrarave: { english: "Ultra Rave", korean: "울트라 레이브" },
  clear: { english: "Song clear", korean: "곡 클리어" },
  gameover: { english: "Game over", korean: "게임오버" },
  retry: { english: "Retry", korean: "곡 다시하기" },
  exit: { english: "Exit game", korean: "게임 나가기" },
  powerUp: { english: "Card Power Up success", korean: "카드 강화 성공" },
  upgrade: { english: "Card Upgrade success", korean: "카드 업그레이드 성공" },
  shop: { english: "Shop", korean: "상점" },
  attendance: { english: "Attendance", korean: "출석" },
  missionClear: { english: "Weekly mission completion", korean: "주간미션 완료" },
  challClear: { english: "Challenge clear", korean: "챌린지 클리어" },
  challFailed: { english: "Challenge failed", korean: "챌린지 실패" },
  challGameover: { english: "Challenge game over", korean: "챌린지 게임오버" },
  challRetry: { english: "Challenge retry", korean: "챌린지 다시하기" },
} as const satisfies Record<Exclude<VoiceClip, "preview">, EventText>;

export const Voice = Schema.Struct({
  isUsed: Schema.Boolean,
  clips: Schema.Record(Schema.Literals(VOICE_CLIPS), Schema.NullOr(SoundPath)),
}).check(
  Schema.makeFilter(
    ({ isUsed, clips }) => !isUsed || VOICE_CLIPS.some((clip) => clips[clip] !== null),
  ),
);
export type Voice = typeof Voice.Type;

/** The voice and the handwriting of one artist, which players can switch on. */
export const ArtistPack = Schema.Struct({
  code: Schema.Int,
  name: Schema.String,
  artist: Schema.Int,
  /** In diamonds. */
  price: between(1, 100_000),
  /** Players who have a pack keep it when it is not sold any more. */
  isOnSale: Schema.Boolean,
  /** In the list of packs. */
  picture: PicturePath,
  /** In the window about the pack. */
  detailPicture: PicturePath,
  handwriting: Handwriting,
  voice: Voice,
});
export type ArtistPack = typeof ArtistPack.Type;

export const MOST_IN_BUNDLE = 10;

/** Wallpapers and profile pictures that are sold together for some time. Every player can buy it once. */
export const Bundle = Schema.Struct({
  /** Also the number that the game buys it with. */
  code: Schema.Int,
  name: EventText,
  /** Next to the picture. The game adds what is in it to the window with the details. */
  text: EventText,
  picture: PicturePath,
  price: Price,
  contents: Schema.Array(Schema.Union([BackgroundPrize, ProfileSetPrize])).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MOST_IN_BUNDLE),
  ),
  startsAt: KoreanMinute,
  endsAt: KoreanMinute,
}).check(startsBeforeItEnds);
export type Bundle = typeof Bundle.Type;

/** The game stores these numbers in 16 bits. The original wallpapers end at 1,076, and the packs at 10. */
export const FIRST_NEW_WALLPAPER = 10_001;
export const FIRST_NEW_ARTIST_PACK = 1_001;

/** The game has all offers in one table. Those for limited packs start from 10,000, with two for each release. */
export const FIRST_BUNDLE = 20_001;

/** What players get instead of something they have already, as the texts of the original game promise. */
export const DUPLICATE_DIAMONDS = { background: 400, profilePicture: 30 };

export const isOnSaleAt = (
  { startsAt, endsAt }: { readonly startsAt: string | null; readonly endsAt: string | null },
  time: number,
): boolean =>
  (startsAt === null || momentOf(startsAt) <= time) && (endsAt === null || time < momentOf(endsAt));

/** The game lists a pack three times, once for each kind of phone. */
const DEVICES = [0, 1, 2] as const;

/** The numbers that the game buys a pack with, by the kind of phone. All three have the same price. */
export const storeCodesOf = ({
  code,
}: Pick<ArtistPack, "code">): ReadonlyArray<{ readonly code: number; readonly device: number }> =>
  DEVICES.map((device) => ({ code: code * DEVICES.length + device, device }));
