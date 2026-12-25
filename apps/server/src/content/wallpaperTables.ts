import type { GameCatalog } from "@sslo/content/catalog";
import { describePeriod, type EventRun, gameCodeOf, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import { missionsIn } from "@sslo/content/missions";
import type { Prize } from "@sslo/content/prizes";
import { type Bundle, FIRST_NEW_WALLPAPER, type Wallpaper } from "@sslo/content/storeItems";
import type { EventText } from "@sslo/content/texts";
import { Equal } from "effect";
import { bundlePlace, openBundles } from "./bundleTables.ts";
import type { Publication } from "./missionNumbers.ts";
import {
  type AddressOf,
  byCode,
  change,
  type Columns,
  type EditsAndTexts,
  type NewText,
  newText,
  type Put,
  putRows,
  textCode,
} from "./tables.ts";

/** Tabs of the shop. The one for sale is new, because the game only had free wallpapers and those of events. */
const TABS = { free: 7000, reward: 7001, sale: 7002 };
/** The game's own text for "Normal Wallpaper". */
const SALE_TAB_NAME = 64_200_017;

/** The game's numbers for how a wallpaper is sold. It writes "Limited" on the ones whose sale ends. */
const SELL_TYPES = { always: 0, limited: 1, reward: 2, free: 3 };

/** The numbers for currencies here are those of rewards. */
const WALLPAPER_CURRENCIES = { diamond: 9, rhythm_point: 10 };
/**
 * An event that ended long ago. The game looks up the event of each wallpaper that is a reward, and stops if there is
 * none.
 */
const PAST_EVENT = 122;

/** The game's own texts for wallpapers: that it is free, and "Event Mission Reward". */
const FREE_TEXT = 183_000_002;
const REWARD_NAME = 181_413_017;

/** No wallpaper has the number 0, so the texts that several share are there. */
const SHARED = 0;
const SALE_TEXT: NewText = {
  code: textCode("wallpaper", SHARED, 0),
  text: "Decorate your Lobby!\nEquip freely by pressing 'Apply Wallpaper' button after you buy it.\n\n*This item is permanently available for usage\nafter you obtain.",
  korean:
    "로비를 꾸며주세요!\n구매 후 '배경 사용하기'를 눌러 자유롭게 장착할 수 있습니다.\n\n*해당 상품은 획득 시 영구적으로 사용할 수 있습니다.",
};
const REWARD_TEXT: NewText = {
  code: textCode("wallpaper", SHARED, 1),
  text: "This wallpaper is a reward.\n\nDecorate your Lobby!\nEquip freely by pressing 'Apply Wallpaper' button after you obtain.\n\n*This item is permanently available for usage\nafter you obtain.",
  korean:
    "보상으로 획득할 수 있는 배경입니다.\n\n로비를 꾸며주세요!\n획득 후 '배경 사용하기'를 눌러 자유롭게 장착할 수 있습니다.\n\n*해당 상품은 획득 시 영구적으로 사용할 수 있습니다.",
};

/** What the button of a wallpaper says that players buy in an offer. */
const OFFER_NAME: NewText = {
  code: textCode("wallpaper", SHARED, 2),
  text: "Part of a Set",
  korean: "세트 구성품",
};

/** What gives a wallpaper that is not for sale by itself. */
type Source =
  | { readonly kind: "event"; readonly run: EventRun; readonly name: EventText }
  | { readonly kind: "offer"; readonly bundle: Bundle };

/**
 * The events and offers that are not over and give a wallpaper, by its number. Events come first, because they are free
 * and the game has a button that leads to them.
 */
const sourcesIn = (publication: Publication): ReadonlyMap<number, Source> => {
  const { content, catalog, publishedAt } = publication;
  const found = new Map<number, Source>();
  for (const run of content.events) {
    const event = catalog.events.find((candidate) => isRunOf(run, candidate));
    if (event === undefined || momentOf(run.endsAt) <= publishedAt) continue;
    const prizes: ReadonlyArray<Prize | null> =
      event.kind === "missions"
        ? missionsIn(event).map(({ mission }) => mission.reward)
        : event.kind === "star_pass"
          ? event.levels.flatMap(({ free, premium }) => [free, premium])
          : [];
    for (const prize of prizes)
      if (prize?.kind === "background" && !found.has(prize.code))
        found.set(prize.code, { kind: "event", run, name: event.name });
  }
  for (const bundle of openBundles(publication))
    for (const { kind, code } of bundle.contents)
      if (kind === "background" && !found.has(code)) found.set(code, { kind: "offer", bundle });
  return found;
};

/** Names what gives a wallpaper, in the words of the original game. */
const sourceText = (source: Source): EventText => {
  if (source.kind === "offer") {
    const { name } = source.bundle;
    const place = bundlePlace(source.bundle);
    return {
      english: `Part of '${name.english}'\n\nIn the Shop : ${place.english}\n\nDecorate your Lobby!\nEquip freely by pressing 'Apply Wallpaper' button after you obtain.\n\n*This item is permanently available for usage\nafter you obtain.`,
      korean: `'${name.korean ?? name.english}' 구매 시 획득할 수 있습니다.\n\n상점 : ${place.korean}\n\n로비를 꾸며주세요!\n획득 후 '배경 사용하기'를 눌러 자유롭게 장착할 수 있습니다.\n\n*해당 상품은 획득 시 영구적으로 사용할 수 있습니다.`,
    };
  }
  const { run, name } = source;
  const period = describePeriod(run);
  return {
    english: `Reward from '${name.english}'\n\nEvent Period : ${period.english}\n\nDecorate your Lobby!\nEquip freely by pressing 'Apply Wallpaper' button after you obtain.\n\n*This item is permanently available for usage\nafter you obtain.`,
    korean: `'${name.korean ?? name.english}' 보상으로 획득할 수 있습니다.\n\n이벤트 기간 : ${period.korean}\n\n로비를 꾸며주세요!\n획득 후 '배경 사용하기'를 눌러 자유롭게 장착할 수 있습니다.\n\n*해당 상품은 획득 시 영구적으로 사용할 수 있습니다.`,
  };
};

/** How the shop shows a wallpaper, and whether somebody can buy it there. */
const accessColumns = ({ code, access }: Wallpaper, source: Source | undefined): Columns => {
  const notForSale = { paymentCategory: null, bgPrice: 0 };
  const nothing = { sellName: null, isLink: false, eventManagementID: null };
  switch (access.kind) {
    case "free":
      return {
        ...notForSale,
        ...nothing,
        sellType: SELL_TYPES.free,
        storeMenuID: TABS.free,
        description: FREE_TEXT,
        sellStartAt: null,
        sellEndAt: null,
      };
    case "sale":
      return {
        ...nothing,
        sellType: access.endsAt === null ? SELL_TYPES.always : SELL_TYPES.limited,
        storeMenuID: TABS.sale,
        description: SALE_TEXT.code,
        paymentCategory: WALLPAPER_CURRENCIES[access.price.currency],
        bgPrice: access.price.amount,
        sellStartAt: access.startsAt === null ? null : momentOf(access.startsAt),
        sellEndAt: access.endsAt === null ? null : momentOf(access.endsAt),
      };
    case "reward": {
      const run = source?.kind === "event" ? source.run : undefined;
      return {
        ...notForSale,
        sellName: source?.kind === "offer" ? OFFER_NAME.code : REWARD_NAME,
        sellType: SELL_TYPES.reward,
        storeMenuID: TABS.reward,
        description: source === undefined ? REWARD_TEXT.code : textCode("wallpaper", code, 1),
        isLink: run !== undefined,
        eventManagementID: run === undefined ? PAST_EVENT : gameCodeOf(run),
        // Never a start in the future, because the game hides those, also from players who have the wallpaper
        sellStartAt: null,
        sellEndAt: run === undefined ? null : momentOf(run.endsAt),
      };
    }
  }
};

/** Puts wallpapers into the game's tables. The original ones keep their rows as long as nothing changes. */
export const wallpaperEdits = (
  original: GameCatalog,
  publication: Publication,
  addressOf: AddressOf,
): EditsAndTexts => {
  const { wallpapers } = publication.catalog;
  const originals = byCode(original.wallpapers);
  const sources = sourcesIn(publication);
  /** The game's own names begin with "[Event]" or "[Free]", so they only fit as long as players get it the same way. */
  const isRenamed = ({ code, name, access }: Wallpaper) => {
    const before = originals.get(code);
    return before?.name !== name || before.access.kind !== access.kind;
  };
  const sourceOf = ({ code, access }: Wallpaper) =>
    access.kind === "reward" ? sources.get(code) : undefined;

  const put =
    (wallpaper: Wallpaper): Put =>
    (row) => {
      const { code, name, group, small, large } = wallpaper;
      const before = originals.get(code);
      const nameText = textCode("wallpaper", code);
      const columns = {
        ...(isRenamed(wallpaper) && { bgName: nameText, itemName: nameText }),
        ...(before?.group !== group && { groupID: group }),
        ...(before?.small !== small && { bgImageSmall: addressOf(small) }),
        ...(before?.large !== large && { bgImageLarge: addressOf(large) }),
      };
      return row === undefined
        ? {
            ...columns,
            code,
            productFontColor: "0xFFFFFFFF",
            productBgColor: "0x535d9cFF",
            analyticsData: name,
          }
        : change(row, columns);
    };

  const putInStore =
    (wallpaper: Wallpaper): Put =>
    (row) => {
      const { code, name, access } = wallpaper;
      const source = sourceOf(wallpaper);
      const isSame = source === undefined && Equal.equals(originals.get(code)?.access, access);
      const columns = isSame ? {} : accessColumns(wallpaper, source);
      return row === undefined
        ? {
            ...columns,
            // The game finds one by the number of the other, so both have to be the same
            code,
            lobbyBgID: code,
            // The newest one is the first in its tab, and the newest original one has 0
            orderIndex: FIRST_NEW_WALLPAPER - code - 1,
            bgSku: null,
            targetDevice: null,
            analyticsPrice: null,
            currencyCode: null,
            isNonPurchasable: null,
            analyticsData: name,
          }
        : change(row, columns);
    };

  const isChanged = ({ code, access }: Wallpaper) =>
    !Equal.equals(originals.get(code)?.access, access);
  return {
    edits: [
      { table: "lbg", edit: putRows(wallpapers.map((one) => [one.code, put(one)])) },
      { table: "lbs", edit: putRows(wallpapers.map((one) => [one.code, putInStore(one)])) },
      {
        table: "smp",
        edit: (rows) => {
          const example = rows.find(({ code }) => code === TABS.reward);
          const isEmpty = wallpapers.every(({ access }) => access.kind !== "sale");
          return isEmpty || example === undefined
            ? rows
            : [
                ...rows,
                {
                  ...example,
                  code: TABS.sale,
                  tabName: SALE_TAB_NAME,
                  orderIndex: TABS.sale - TABS.free,
                },
              ];
        },
      },
    ],
    texts: [
      ...wallpapers
        .filter(isRenamed)
        .map(({ code, name }) => ({ code: textCode("wallpaper", code), text: name })),
      ...wallpapers.flatMap((wallpaper) => {
        const source = sourceOf(wallpaper);
        return source === undefined
          ? []
          : [newText(textCode("wallpaper", wallpaper.code, 1), sourceText(source))];
      }),
      ...(wallpapers.some(isChanged) ? [SALE_TEXT, REWARD_TEXT] : []),
      ...([...sources.values()].some(({ kind }) => kind === "offer") ? [OFFER_NAME] : []),
    ],
  };
};
