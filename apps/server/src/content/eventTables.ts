import { boxNames, describeBox, ORIGINAL_BOXES } from "@sslo/content/boxes";
import {
  type CollectingEvent,
  describePeriod,
  type EventRun,
  type EventText,
  gameCodeOf,
  isRunOf,
  type NormalBox,
  type PremiumBox,
} from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import type { PrizeNames } from "@sslo/content/prizes";
import { Equal } from "effect";
import type { Revision } from "./LiveContent.ts";
import { numberedRuns } from "./missionNumbers.ts";
import { missionEventRows, type Tools } from "./missionTables.ts";
import { type AddressOf, type Edit, type NewText, type Row, textCode } from "./tables.ts";
import { fillPeriod } from "./textBook.ts";

type Content = Pick<Revision, "content" | "catalog" | "publishedAt">;

/** The game's number for collecting events in its list of all kinds. */
export const COLLECTING = 1;

/** The texts of one run, by their place among the ten that it has room for. */
const TEXTS = { name: 0, title: 1, item: 2, description: 3, help: 4, normalBox: 5, premiumBox: 6 };

const textOf = (run: EventRun, text: keyof typeof TEXTS): number =>
  textCode("event", gameCodeOf(run), TEXTS[text]);

/** The game's own texts about what is in the boxes, with the odds. */
const ORIGINAL_BOX_TEXTS = { normal: 21_700_304, premium: 21_700_305 };

const hasOriginalText = ({ contents }: NormalBox): boolean =>
  Equal.equals(contents, ORIGINAL_BOXES.normal.contents);

/** This text also names the wait and how many there are a day. */
const hasOriginalPremiumText = ({ contents, hours, perDay }: PremiumBox): boolean =>
  hours === ORIGINAL_BOXES.premium.hours &&
  perDay === ORIGINAL_BOXES.premium.perDay &&
  Equal.equals(contents, ORIGINAL_BOXES.premium.contents);

/** All runs on the schedule with their events. Ended ones stay, so that nothing has to be loaded again without them. */
const runsIn = ({ content, catalog }: Content) =>
  content.events.flatMap((run) => {
    const event = catalog.events.find((candidate) => isRunOf(run, candidate));
    return event === undefined ? [] : [{ run, event }];
  });

const boxText = (
  contents: NormalBox["contents"],
  names: PrizeNames,
  rules: ReadonlyArray<string>,
): string =>
  [
    "What can be in it",
    "",
    ...describeBox(contents, names).map(
      ({ text, percent }) => `${text.slice(0, 1).toUpperCase()}${text.slice(1)} (${percent}%)`,
    ),
    "",
    ...rules.map((rule) => `※ ${rule}`),
  ].join("\n");

const textsOf = (
  run: EventRun,
  event: CollectingEvent,
  names: PrizeNames,
): ReadonlyArray<NewText> => {
  const period = describePeriod(run);
  /** With the dates of this run. Texts that nobody has translated are in English everywhere. */
  const withPeriod = (original: EventText) => {
    const { english, korean } = fillPeriod(original, period);
    return { text: english, korean: korean ?? english };
  };
  const { normalBox, premiumBox } = event;
  const name = withPeriod(event.name);
  const white = (text: string) => `<color=#FFFFFFFF>${text}</color>`;
  return [
    { code: textOf(run, "name"), ...name },
    // The game's own titles are white on the picture as well
    { code: textOf(run, "title"), text: white(name.text), korean: white(name.korean) },
    { code: textOf(run, "item"), ...withPeriod(event.item) },
    { code: textOf(run, "description"), ...withPeriod(event.description) },
    { code: textOf(run, "help"), ...withPeriod(event.help) },
    ...(hasOriginalText(normalBox)
      ? []
      : [
          {
            code: textOf(run, "normalBox"),
            text: boxText(normalBox.contents, names, [
              "You can open as many as you want until the event ends.",
            ]),
          },
        ]),
    ...(hasOriginalPremiumText(premiumBox)
      ? []
      : [
          {
            code: textOf(run, "premiumBox"),
            text: boxText(premiumBox.contents, names, [
              `One is free every ${premiumBox.hours === 1 ? "hour" : `${premiumBox.hours} hours`}. Opening any premium box starts the wait again.`,
              `You can open up to ${premiumBox.perDay} a day.`,
              "Both start again at midnight KST.",
            ]),
          },
        ]),
  ];
};

/** The texts of collecting events, which go into one table with everything else that players can read. */
export const eventTexts = (revision: Content): ReadonlyArray<NewText> => {
  const names = boxNames(revision.catalog);
  return runsIn(revision).flatMap(({ run, event }) =>
    event.kind === "collecting" ? textsOf(run, event, names) : [],
  );
};

const listedRow = (run: EventRun, { banner }: CollectingEvent, addressOf: AddressOf): Row => ({
  code: gameCodeOf(run),
  eventType: COLLECTING,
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
  // The game puts items on notes until the later one of the two, so another time would only confuse
  eventItemEndAt: momentOf(run.endsAt),
  orderIndex: gameCodeOf(run),
});

const collectingRow = (
  run: EventRun,
  { normalBox, premiumBox, itemPicture, background }: CollectingEvent,
  addressOf: AddressOf,
): Row => ({
  code: gameCodeOf(run),
  TitleLocale: textOf(run, "title"),
  itemLocale: textOf(run, "item"),
  eventDescLocale: textOf(run, "description"),
  DescLocale1: hasOriginalText(normalBox) ? ORIGINAL_BOX_TEXTS.normal : textOf(run, "normalBox"),
  DescLocale2: hasOriginalPremiumText(premiumBox)
    ? ORIGINAL_BOX_TEXTS.premium
    : textOf(run, "premiumBox"),
  openItemValue1: normalBox.price,
  openItemCooltime1: 0,
  openItemValue2: premiumBox.price,
  openItemCooltime2: premiumBox.hours,
  openItemValue3: premiumBox.diamonds,
  openItemMaxcount: premiumBox.perDay,
  paymentItem: 2,
  eventItemImage: addressOf(itemPicture),
  eventBgImage: addressOf(background),
});

/** Adds a row for each run to the game's list of events, and its rows to the table for its kind. */
export const eventEdits = (revision: Content, tools: Tools): ReadonlyArray<Edit> => {
  const { addressOf } = tools;
  const numbers = new Map(numberedRuns(revision).map((numbered) => [numbered.run.id, numbered]));
  const rows = runsIn(revision).map(({ run, event }) =>
    event.kind === "collecting"
      ? {
          listed: listedRow(run, event, addressOf),
          collecting: [collectingRow(run, event, addressOf)],
          missions: [],
        }
      : { ...missionEventRows(revision, run, event, numbers.get(run.id), tools), collecting: [] },
  );
  return [
    { table: "emt", edit: (before) => [...before, ...rows.map(({ listed }) => listed)] },
    { table: "cet", edit: (before) => [...before, ...rows.flatMap((row) => row.collecting)] },
    { table: "emd", edit: (before) => [...before, ...rows.flatMap((row) => row.missions)] },
  ];
};
