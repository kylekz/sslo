import { describePeriod, type EventRun, gameCodeOf, PERIOD } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import { COUNT } from "@sslo/content/missions";
import type { PassOffer } from "@sslo/content/offers";
import { passMissions, PREMIUM_LEVEL, type StarPass, thresholdsOf } from "@sslo/content/passes";
import type { EventText } from "@sslo/content/texts";
import { type NumberedPass, numberedPasses, type Publication } from "./missionNumbers.ts";
import { isThemeOn, PLAIN_CONDITION, textsOfRun, type Tools, uriOf } from "./missionTables.ts";
import type { PassLooks } from "./rewardLooks.ts";
import {
  type Columns,
  type Edit,
  NEVER,
  type NewText,
  type Row,
  type Rows,
  textCode,
} from "./tables.ts";
import { fill, fillPeriod } from "./textBook.ts";

/** The game's number for star passes in its list of all kinds of events. */
export const STAR_PASS = 3;

/** The texts of one run, by their place among the ten that it has room for. */
const TEXTS = { name: 0, help: 1, offerName: 2, offerBanner: 3, offerDetails: 4 };

const textOf = (run: EventRun, text: keyof typeof TEXTS): number =>
  textCode("event", gameCodeOf(run), TEXTS[text]);

/** A star with "POINT" on it, and the words next to it. */
const POINTS = { itemIcon: 966, itemName: 70_008_000 };

/** The tab of the shop that sells premium passes. All offers that the original game had there are over. */
export const PASS_TAB = 102;
/** The game's own text for "Star Pass". */
const PASS_TAB_NAME = 31_015_018;

/**
 * What the button for the premium pass says, inside of the pass. The game would sell it for real money there, so our
 * passes are never on sale by its table, and then it shows this text.
 */
const NOT_ON_SALE = {
  code: 181_450_033,
  text: "Get the Premium Pass in the shop, under [Star Pass], for Diamonds.",
  korean: "프리미엄 패스는 상점의 [스타패스] 탭에서 다이아몬드로 구매할 수 있습니다.",
} satisfies NewText;

/** What the shop says about the premium side of a pass. */
const offerDetails = ({ levels }: StarPass): EventText => {
  const tier = Math.min(PREMIUM_LEVEL, levels.length);
  return {
    english: [
      `Event Period : ${PERIOD}`,
      "",
      "Premium Pass Details",
      "",
      `1. Opens all ${levels.length} premium rewards of this Star Pass,\nalso those of Tiers you have reached already`,
      `2. Takes you to Tier ${tier} at once\n(Your Tier stays the same if it is ${tier} or higher.)`,
      "",
      "※ You can buy it any time during the event, and only once.",
      "※ Look into the Star Pass before you buy it here. If the premium\nrewards are still locked afterwards, start the game again.",
      "※ Rewards that you do not take before the event ends are lost.",
    ].join("\n"),
    korean: [
      `이벤트 기간 : ${PERIOD}`,
      "",
      "프리미엄 패스 구매 시 혜택",
      "",
      `1. 이미 달성한 Tier를 포함하여\n프리미엄 보상 ${levels.length}개 모두 활성화`,
      `2. 구매 즉시 Tier ${tier} 달성\n(이미 Tier ${tier} 이상일 경우 Tier는 그대로 유지됩니다.)`,
      "",
      "※ 이벤트 기간 동안 언제든 1회 구매할 수 있습니다.",
      "※ 구매 전에 스타 패스를 먼저 열어 주세요. 구매 후에도 프리미엄 보상이\n잠겨 있다면 게임을 다시 시작해 주세요.",
      "※ 이벤트가 종료되면 받지 않은 보상은 사라집니다.",
    ].join("\n"),
  };
};

/** The texts that name a run or its dates. All others are the same in each run. */
export const passTexts = (run: EventRun, pass: StarPass): ReadonlyArray<NewText> => {
  const period = describePeriod(run);
  const newText = (text: keyof typeof TEXTS, words: EventText): NewText => {
    const { english, korean } = fillPeriod(words, period);
    return { code: textOf(run, text), text: english, korean: korean ?? english };
  };
  const { english, korean } = pass.name;
  return [
    newText("name", pass.name),
    newText("help", pass.help),
    newText("offerName", { english: "Premium Pass", korean: "프리미엄 패스" }),
    newText("offerBanner", {
      english: `Premium Pass\n'${english}'`,
      korean: korean && `프리미엄 패스\n'${korean}'`,
    }),
    newText("offerDetails", offerDetails(pass)),
  ];
};

/** Texts of the game that mean something else as soon as there are star passes. */
export const PASS_CORRECTIONS: ReadonlyArray<NewText> = [NOT_ON_SALE];

export const listedPass = (run: EventRun, { banner }: StarPass, { addressOf }: Tools): Row => ({
  code: gameCodeOf(run),
  eventType: STAR_PASS,
  eventCode: gameCodeOf(run),
  eventGroupCode: null,
  eventPeriod: null,
  eventNameLocale: textOf(run, "name"),
  helpDescLocale: textOf(run, "help"),
  eventImageMain: addressOf(banner),
  eventImageHead: addressOf(banner),
  eventImageTail: null,
  eventImageTailbg: null,
  eventStartAt: momentOf(run.startsAt),
  eventEndAt: momentOf(run.endsAt),
  eventItemEndAt: momentOf(run.endsAt),
  orderIndex: gameCodeOf(run),
});

const passRow = ({ run, pass }: NumberedPass): Row => ({
  code: gameCodeOf(run),
  passMaxTier: pass.levels.length,
  tierPrice: pass.levelPrice,
  passStartAt: momentOf(run.startsAt),
  passEndAt: momentOf(run.endsAt),
  analyticsData: "",
});

/** The game's numbers for iPhones and Android. It only loads the rows of its own device. */
const DEVICES = [1, 2];

/**
 * The offer for real money, which has to be there but is never on sale. Without it, the button for the premium pass
 * stops the game. The game also asks Apple or Google about each product when it starts, and cannot start if two have the
 * same name or one has none. So each gets a name that no product has.
 */
const realMoneyRows = (passes: ReadonlyArray<NumberedPass>, { addressOf }: Tools) =>
  passes.flatMap(({ run, pass }, index) =>
    DEVICES.map((targetDevice, place): Row => {
      const code = 10_001 + index * DEVICES.length + place;
      return {
        code,
        starPassID: gameCodeOf(run),
        targetDevice,
        passSku: `not.for.sale.${code}`,
        passPrice: 0,
        analyticsPrice: 0,
        currencyCode: "KRW",
        analyticsData: "",
        passName: textOf(run, "offerName"),
        description: textOf(run, "offerDetails"),
        productImage: addressOf(pass.banner),
        sellStartAt: NEVER,
        sellEndAt: null,
      };
    }),
  );

const freeRows = ({ run, pass, firstLevel }: NumberedPass, looks: PassLooks) => {
  const thresholds = thresholdsOf(pass.levels);
  return pass.levels.map(({ points, free }, index): Row => {
    const look = free && looks(free);
    return {
      code: firstLevel + index,
      starPassID: gameCodeOf(run),
      passTier: index + 1,
      passExperience: points,
      passCumulativeExperience: thresholds[index] ?? 0,
      freePassItemIcon: look && look.icon,
      freePassRewardQuantity: look && look.quantity,
    };
  });
};

const premiumRows = (
  { run, pass, firstLevel }: NumberedPass,
  looks: PassLooks,
  { addressOf }: Tools,
) =>
  pass.levels.map(({ premium, preview }, index): Row => {
    const { icon, quantity } = looks(premium);
    // The game stops if it finds no preview at all, so the last level always has one
    const picture = preview ?? (index === pass.levels.length - 1 ? pass.preview : null);
    return {
      code: firstLevel + index,
      starPassID: gameCodeOf(run),
      passTier: index + 1,
      premiumPassItemIcon: icon,
      premiumPassQuantity: quantity,
      preview: picture !== null,
      previewImage: picture && addressOf(picture),
    };
  });

/** Also makes the texts of runs that have ended, so that a publication without news does not change the texts. */
const missionRows = (
  publication: Publication,
  run: EventRun,
  pass: StarPass,
  firstMission: number,
  { texts }: Tools,
) => {
  const numberOf = textsOfRun(texts, run);
  const hasLimitedPacks = isThemeOn(publication, momentOf(run.startsAt), momentOf(run.endsAt));
  const places = new Map<string, number>();
  return passMissions(pass).map(({ mission, time }, index): Row => {
    const day = time.kind === "day" ? time.weekday : null;
    const week = time.kind === "week" ? time.week : 0;
    const place = (places.get(`${week} ${day}`) ?? 0) + 1;
    places.set(`${week} ${day}`, place);
    const { title, text, goal, link, points } = mission;
    return {
      code: firstMission + index,
      starPassID: gameCodeOf(run),
      weeklyMissionType: week,
      dailyMissionType: day,
      orderIndex: place,
      titleLocale: numberOf(title),
      descLocale: numberOf(fill(text, COUNT, goal.count.toLocaleString("en"))),
      conditionCode: PLAIN_CONDITION,
      value: goal.count,
      uri: uriOf(link, hasLimitedPacks),
      item: 0,
      rewardQuantity: points,
      ...POINTS,
    };
  });
};

/** What the shop shows for the premium side of a pass. All other columns are as in any offer for diamonds. */
export const passOfferColumns = (
  { run, pass, code, price, startsAt, endsAt }: PassOffer,
  { addressOf }: Pick<Tools, "addressOf">,
): Columns & { readonly code: number } => ({
  code,
  storeMenuID: PASS_TAB,
  orderIndex: code,
  price,
  // An offer for diamonds, and never one for real money
  paymentType: 1,
  sellType: 0,
  sku: null,
  // Once for each player, and not once a day
  buyCount: 1,
  onedaySell: false,
  sellStartAt: startsAt,
  sellEndAt: endsAt,
  productName: textOf(run, "offerName"),
  productDescription: textOf(run, "offerBanner"),
  description: textOf(run, "offerDetails"),
  productImage: addressOf(pass.shopPicture ?? pass.preview),
});

/** Adds the star passes that are on or planned to the tables that only they have, and names their tab in the shop. */
export const passEdits = (
  publication: Publication,
  runs: ReadonlyArray<{ readonly run: EventRun; readonly pass: StarPass }>,
  tools: Tools & { readonly passLooks: PassLooks },
): ReadonlyArray<Edit> => {
  const open = numberedPasses(publication);
  const numbers = new Map(open.map((numbered) => [numbered.run.id, numbered]));
  const missions = runs.flatMap(({ run, pass }) => {
    const numbered = numbers.get(run.id);
    const rows = missionRows(publication, run, pass, numbered?.firstMission ?? 0, tools);
    return numbered === undefined ? [] : rows;
  });
  const add =
    (rows: Rows) =>
    (before: Rows): Rows => [...before, ...rows];
  return [
    { table: "sps", edit: add(open.map(passRow)) },
    { table: "spi", edit: add(realMoneyRows(open, tools)) },
    { table: "fpr", edit: add(open.flatMap((pass) => freeRows(pass, tools.passLooks))) },
    { table: "ppr", edit: add(open.flatMap((pass) => premiumRows(pass, tools.passLooks, tools))) },
    { table: "pms", edit: add(missions) },
    {
      table: "smp",
      edit: (rows) =>
        open.length === 0
          ? rows
          : rows.map((row) => (row.code === PASS_TAB ? { ...row, tabName: PASS_TAB_NAME } : row)),
    },
  ];
};
