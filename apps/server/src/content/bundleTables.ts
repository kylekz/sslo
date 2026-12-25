import type { GameCatalog } from "@sslo/content/catalog";
import { momentOf } from "@sslo/content/koreanDays";
import type { Bundle, Price } from "@sslo/content/storeItems";
import type { EventText } from "@sslo/content/texts";
import type { Publication } from "./missionNumbers.ts";
import {
  type AddressOf,
  type Columns,
  type EditsAndTexts,
  type NewText,
  newText,
  textCode,
} from "./tables.ts";

/** A tab of the shop for packages that ended long ago. It gets the game's own text for "Special offer!". */
const OFFERS_TAB = 103;
const OFFERS_TAB_NAME = 64_200_082;

/**
 * A tab of our own for offers with nothing but wallpapers, next to the game's tabs for wallpapers. The game shows a tab
 * in the section of its `tabGroup`, and fills it by its `storeType`, so offers can be in any section.
 */
const WALLPAPER_SETS_TAB = 7003;
const FREE_WALLPAPERS_TAB = 7000;
const OFFERS_TYPE = 1;
/** No offer has the number 0. */
const WALLPAPER_SETS_NAME: NewText = {
  code: textCode("bundle", 0),
  text: "Wallpaper Sets",
  korean: "배경 세트",
};

/** Behind the picture of an offer. It is the game's own for the "Special" tab, and fills the whole tile: 236 × 478. */
const BACKDROP = "/resources/images/store/bg/shop_bg_special.png";

const isWallpaperSet = ({ contents }: Bundle): boolean =>
  contents.every(({ kind }) => kind === "background");

/** The tab of the shop that an offer is in. */
export const bundleTab = (bundle: Bundle): number =>
  isWallpaperSet(bundle) ? WALLPAPER_SETS_TAB : OFFERS_TAB;

/** Where players find an offer, in the words of the shop. */
export const bundlePlace = (bundle: Bundle): EventText =>
  isWallpaperSet(bundle)
    ? { english: "Lobby Wallpaper > Wallpaper Sets", korean: "로비 배경 > 배경 세트" }
    : { english: "Recommended > Special offer!", korean: "추천 상품 > 특별 상품!" };

/** Offers have other numbers for them, and an icon for each. */
const OFFER_CURRENCIES = {
  diamond: { paymentType: 1, paymentIcon: 608 },
  rhythm_point: { paymentType: 3, paymentIcon: 609 },
} satisfies Record<Price["currency"], Columns>;

const nameIn = (
  all: ReadonlyArray<{ readonly code: number; readonly name: string }>,
  code: number,
) => all.find((one) => one.code === code)?.name ?? "";

/** What the window about an offer says: the text of the panel, what is in it, and the rules. */
const bundleText = ({ name, text, contents }: Bundle, catalog: GameCatalog): EventText => {
  const lines = contents.map(({ kind, code }) =>
    kind === "background"
      ? {
          english: `Wallpaper '${nameIn(catalog.wallpapers, code)}'`,
          korean: `배경 '${nameIn(catalog.wallpapers, code)}'`,
        }
      : {
          english: `Profile Set '${nameIn(catalog.profileSets, code)}'`,
          korean: `프로필 세트 '${nameIn(catalog.profileSets, code)}'`,
        },
  );
  const albums = [
    ...new Set(
      contents.flatMap(({ kind, code }) => {
        const set =
          kind === "profile_set" &&
          catalog.profileSets.find((candidate) => candidate.code === code);
        return set ? [nameIn(catalog.groups, set.group)] : [];
      }),
    ),
  ];
  return {
    english: [
      name.english,
      "",
      text.english,
      "",
      "What's Inside",
      ...lines.map(({ english }) => english),
      "",
      "*This offer is available for purchase 1 time\nduring the sale period.",
      ...(albums.length === 0
        ? []
        : [`*Limited Profiles are available at\nMy Info > Profile > ${albums.join(", ")}.`]),
      "*For items you already have, you get 30 Diamonds per profile\nand 400 Diamonds per Wallpaper instead.",
    ].join("\n"),
    korean: [
      name.korean ?? name.english,
      "",
      text.korean ?? text.english,
      "",
      "구성품",
      ...lines.map(({ korean }) => korean),
      "",
      "*해당 상품은 판매 기간 동안 1회만 구매 가능합니다.",
      ...(albums.length === 0
        ? []
        : [`*한정 프로필은 MY INFO > Profile > ${albums.join(", ")}에서\n확인할 수 있습니다.`]),
      "*이미 보유 중인 아이템은 프로필 1개당 다이아몬드 30개,\n배경 1개당 다이아몬드 400개로 지급됩니다.",
    ].join("\n"),
  };
};

/** What the shop shows for a bundle. All other columns are as in any offer for diamonds. */
export const bundleColumns = (
  bundle: Bundle,
  addressOf: AddressOf,
): Columns & { readonly code: number } => {
  const { code, price, picture, startsAt, endsAt } = bundle;
  return {
    code,
    storeMenuID: bundleTab(bundle),
    orderIndex: code,
    price: price.amount,
    ...OFFER_CURRENCIES[price.currency],
    // For what players have in the game, and never for real money
    sellType: 0,
    sku: null,
    // Once for each player, and not once a day
    buyCount: 1,
    onedaySell: false,
    sellStartAt: momentOf(startsAt),
    sellEndAt: momentOf(endsAt),
    productName: textCode("bundle", code),
    productDescription: textCode("bundle", code, 1),
    description: textCode("bundle", code, 2),
    productImage: addressOf(picture),
    productBgImage: addressOf(BACKDROP),
  };
};

export const openBundles = ({
  catalog: { bundles },
  publishedAt,
}: Publication): ReadonlyArray<Bundle> =>
  bundles.filter(({ endsAt }) => momentOf(endsAt) > publishedAt);

/** Also the texts of offers that are over, so that a publication without news does not change the texts. */
const bundleTexts = ({ catalog }: Publication): ReadonlyArray<NewText> =>
  catalog.bundles.flatMap((bundle) => [
    newText(textCode("bundle", bundle.code), bundle.name),
    newText(textCode("bundle", bundle.code, 1), bundle.text),
    newText(textCode("bundle", bundle.code, 2), bundleText(bundle, catalog)),
  ]);

/** Names the tabs that offers are in, and makes their texts. Their rows are with all other offers of the shop. */
export const bundleEdits = (_original: GameCatalog, publication: Publication): EditsAndTexts => {
  const tabs = new Set(openBundles(publication).map(bundleTab));
  return {
    edits: [
      {
        table: "smp",
        edit: (rows) => [
          ...rows.map((row) =>
            row.code === OFFERS_TAB && tabs.has(OFFERS_TAB)
              ? { ...row, tabName: OFFERS_TAB_NAME }
              : row,
          ),
          ...rows
            .filter(({ code }) => code === FREE_WALLPAPERS_TAB && tabs.has(WALLPAPER_SETS_TAB))
            .map((example) => ({
              ...example,
              code: WALLPAPER_SETS_TAB,
              tabName: WALLPAPER_SETS_NAME.code,
              storeType: OFFERS_TYPE,
              orderIndex: WALLPAPER_SETS_TAB - FREE_WALLPAPERS_TAB,
            })),
        ],
      },
    ],
    texts: [
      ...bundleTexts(publication),
      ...(publication.catalog.bundles.some(isWallpaperSet) ? [WALLPAPER_SETS_NAME] : []),
    ],
  };
};
