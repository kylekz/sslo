import type { GameCatalog, Group } from "@sslo/content/catalog";
import {
  type ArtistPack,
  storeCodesOf,
  VOICE_CLIPS,
  VOICE_PLACES,
  type VoiceClip,
} from "@sslo/content/storeItems";
import type { EventText } from "@sslo/content/texts";
import type { Publication } from "./missionNumbers.ts";
import {
  type AddressOf,
  byCode,
  change,
  type EditsAndTexts,
  newText,
  type Put,
  putRows,
  textCode,
} from "./tables.ts";

/**
 * When the sale of a pack ended that is off sale. The shop then says so, and its owners can still switch it on. A start
 * in the future would hide it from them as well, and make the list of packs jump back to its start every second.
 */
const LONG_AGO = Date.UTC(2020, 0, 1);

/** Where the game looks for the clips of an artist pack. Each column can have several, which we do not use. */
export const VOICE_COLUMNS = {
  preview: "voicePreview",
  ready: "voiceReady",
  start: "voiceStart",
  ingame: "voiceIngame",
  miss: "voiceMiss",
  ultrarave: "voiceUltrarave",
  clear: "voiceClear",
  gameover: "voiceGameover",
  retry: "voiceRetry",
  exit: "voiceExit",
  powerUp: "voicePowerUp",
  upgrade: "voiceUpgrade",
  shop: "voiceShop",
  attendance: "voiceAttendance",
  missionClear: "voiceMissionClear",
  challClear: "voiceChallClear",
  challFailed: "voiceChallFailed",
  challGameover: "voiceChallGameover",
  challRetry: "voiceChallRetry",
} as const satisfies Record<VoiceClip, string>;

/** The spelling is the game's own. */
const BUTTON_COLUMNS = {
  ready: "UIReadyBT",
  start: "UIStartBT",
  selectMusic: "UIMusicSeletBT",
} as const;

/** Stands in for a preview. The button for it is always there, and the game stops if there is nothing to play. */
export const SILENCE = "/custom/silence.ogg";

const PLACES = VOICE_CLIPS.filter((clip) => clip !== "preview");
const PLACES_IN_LINE = 3;

/** What the shop says about a pack, in the words of the original ones. */
const packText = ({ name, handwriting, voice }: ArtistPack): EventText => {
  const places = PLACES.filter((clip) => voice.clips[clip] !== null).map(
    (clip) => VOICE_PLACES[clip],
  );
  const linesOf = (language: "english" | "korean") =>
    Array.from({ length: Math.ceil(places.length / PLACES_IN_LINE) }, (_, line) =>
      places
        .slice(line * PLACES_IN_LINE, (line + 1) * PLACES_IN_LINE)
        .map((place) => place[language])
        .join(" / "),
    ).map((line) => `- ${line}`);
  const [hasHandwriting, hasVoice] = [handwriting.isUsed, voice.isUsed];
  const what = [
    ...(hasHandwriting ? [{ english: "handwritings", korean: "손글씨" }] : []),
    ...(hasVoice ? [{ english: "voices", korean: "보이스" }] : []),
  ];
  return {
    english: [
      name,
      "",
      `Apply artist ${what.map(({ english }) => english).join(" and ")}\non various places in-game!`,
      ...(hasHandwriting
        ? ["", "Handwriting Locations", "- Ready button / Start button / Music Select button"]
        : []),
      ...(hasVoice ? ["", "Voice Locations", ...linesOf("english")] : []),
    ].join("\n"),
    korean: [
      name,
      "",
      `아티스트의 ${what.map(({ korean }) => korean).join(", ")}를\n게임 내 다양한 곳에 적용해보세요.`,
      ...(hasHandwriting
        ? ["", "손글씨 위치", "- 레디 버튼 / 스타트 버튼 / 뮤직 셀렉트 버튼"]
        : []),
      ...(hasVoice ? ["", "보이스 위치", ...linesOf("korean")] : []),
    ].join("\n"),
  };
};

/** Puts artist packs into the game's tables. The original ones keep their rows as long as nothing changes. */
export const artistPackEdits = (
  original: GameCatalog,
  { catalog }: Publication,
  addressOf: AddressOf,
): EditsAndTexts => {
  const originals = byCode(original.artistPacks);
  const isRenamed = ({ code, name }: ArtistPack) => originals.get(code)?.name !== name;
  /** Whether the text about it is not true any more. */
  const isOther = (pack: ArtistPack) => {
    const { handwriting, voice } = originals.get(pack.code) ?? {};
    const hasSameClips = VOICE_CLIPS.every(
      (clip) => (voice?.clips[clip] === null) === (pack.voice.clips[clip] === null),
    );
    return (
      isRenamed(pack) ||
      handwriting?.isUsed !== pack.handwriting.isUsed ||
      voice?.isUsed !== pack.voice.isUsed ||
      !hasSameClips
    );
  };
  const addressOrNull = (path: string | null) => path && addressOf(path);
  /** The game has a number for an artist in each album. Any of them leads to the same person. */
  const placeOf = (
    artist: number,
  ): { readonly group: Group["code"]; readonly member: number } | undefined => {
    for (const { code: group, members } of catalog.groups) {
      const member = members.find((candidate) => candidate.artist === artist);
      if (member !== undefined) return { group, member: member.code };
    }
    return undefined;
  };

  const put =
    (pack: ArtistPack): Put =>
    (row) => {
      const { code, handwriting, voice } = pack;
      const before = originals.get(code);
      const clipsOf = ({ clips, isUsed }: ArtistPack["voice"]) => ({
        ...clips,
        preview: (isUsed ? clips.preview : null) ?? SILENCE,
      });
      const clips = clipsOf(voice);
      const clipsBefore = before && clipsOf(before.voice);
      const columns = {
        ...(before?.artist !== pack.artist && { artist: placeOf(pack.artist)?.member ?? 0 }),
        voiceUse: voice.isUsed,
        signatureUse: handwriting.isUsed,
        ...Object.fromEntries(
          (["ready", "start", "selectMusic"] as const).flatMap((button) =>
            before?.handwriting[button] === handwriting[button]
              ? []
              : [[BUTTON_COLUMNS[button], addressOrNull(handwriting[button])]],
          ),
        ),
        ...Object.fromEntries(
          VOICE_CLIPS.flatMap((clip) => {
            const path = clips[clip];
            return clipsBefore?.[clip] === path
              ? []
              : [[VOICE_COLUMNS[clip], path === null ? null : [addressOf(path)]]];
          }),
        ),
      };
      return row === undefined
        ? { ...columns, code, playType: 2, voiceTierUp: null }
        : change(row, columns);
    };

  const putInStore =
    (pack: ArtistPack, code: number, device: number): Put =>
    (row) => {
      const before = originals.get(pack.code);
      const columns = {
        price: pack.price,
        sellStartAt: null,
        SellEndAt: pack.isOnSale ? null : LONG_AGO,
        ...(isRenamed(pack) && { productName: textCode("artistPack", pack.code) }),
        ...(isOther(pack) && { description: textCode("artistPack", pack.code, 1) }),
        ...(before?.picture !== pack.picture && { productImage: addressOf(pack.picture) }),
        ...(before?.detailPicture !== pack.detailPicture && {
          descriptionImage: addressOf(pack.detailPicture),
        }),
        ...(before?.artist !== pack.artist && { group: placeOf(pack.artist)?.group ?? 0 }),
      };
      return row === undefined
        ? {
            ...columns,
            code,
            artistPackID: pack.code,
            targetDevice: device,
            storeMenuID: 8000,
            orderIndex: code,
            badgeIconType: 1,
            // For diamonds, and never for real money
            paymentType: 1,
            sku: null,
            analyticsPrice: null,
            currencyCode: null,
            isNonPurchasable: null,
            analyticsData: pack.name,
          }
        : change(row, columns);
    };

  return {
    edits: [
      { table: "atp", edit: putRows(catalog.artistPacks.map((pack) => [pack.code, put(pack)])) },
      {
        table: "ats",
        edit: putRows(
          catalog.artistPacks.flatMap((pack) =>
            storeCodesOf(pack).map(({ code, device }) => [code, putInStore(pack, code, device)]),
          ),
        ),
      },
    ],
    texts: [
      ...catalog.artistPacks
        .filter(isRenamed)
        .map(({ code, name }) => ({ code: textCode("artistPack", code), text: name })),
      ...catalog.artistPacks
        .filter(isOther)
        .map((pack) => newText(textCode("artistPack", pack.code, 1), packText(pack))),
    ],
  };
};
