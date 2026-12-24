import { catalogNames, describeBox, ORIGINAL_BOXES } from "@sslo/content/boxes";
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
import { calendarTexts } from "./calendarTables.ts";
import { numberedRuns, type Publication } from "./missionNumbers.ts";
import { missionEventRows, type Tools } from "./missionTables.ts";
import { listedPass, PASS_CORRECTIONS, passEdits, passTexts } from "./passTables.ts";
import type { PassLooks } from "./rewardLooks.ts";
import { type AddressOf, type Edit, type NewText, type Row, textCode } from "./tables.ts";
import { fillPeriod } from "./textBook.ts";

/** The game's number for collecting events in its list of all kinds. */
export const COLLECTING = 1;

/** The texts of one run, by their place among the ten that it has room for. */
const TEXTS = { name: 0, title: 1, item: 2, description: 3, help: 4 };

const textOf = (run: EventRun, text: keyof typeof TEXTS): number =>
  textCode("event", gameCodeOf(run), TEXTS[text]);

/** The game's own texts about what is in the boxes, with the odds. It shows these two for every event. */
const BOX_TEXTS = { normal: 21_700_304, premium: 21_700_305 };

const hasOriginalText = ({ contents }: NormalBox): boolean =>
  Equal.equals(contents, ORIGINAL_BOXES.normal.contents);

/** This text also names the wait and how many there are a day. */
const hasOriginalPremiumText = ({ contents, hours, perDay }: PremiumBox): boolean =>
  hours === ORIGINAL_BOXES.premium.hours &&
  perDay === ORIGINAL_BOXES.premium.perDay &&
  Equal.equals(contents, ORIGINAL_BOXES.premium.contents);

/** All runs on the schedule with their events. Ended ones stay, so that nothing has to be loaded again without them. */
const runsIn = ({ content, catalog }: Publication) =>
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

const normalBoxText = ({ normalBox }: CollectingEvent, names: PrizeNames): string =>
  boxText(normalBox.contents, names, ["You can open as many as you want until the event ends."]);

const premiumBoxText = ({ premiumBox }: CollectingEvent, names: PrizeNames): string =>
  boxText(premiumBox.contents, names, [
    `One is free every ${premiumBox.hours === 1 ? "hour" : `${premiumBox.hours} hours`}. Opening any premium box starts the wait again.`,
    `You can open up to ${premiumBox.perDay} a day.`,
    "Both start again at midnight KST.",
  ]);

/**
 * Replaces the game's texts about the boxes if they are wrong for an event that is not over. There is only one text for
 * all events and nothing is loaded again when the next one starts, so it describes each of them if their boxes differ.
 */
const boxTexts = (publication: Publication): ReadonlyArray<NewText> => {
  const names = catalogNames(publication.catalog);
  const events = runsIn(publication).flatMap(({ run, event }) =>
    event.kind === "collecting" && momentOf(run.endsAt) > publication.publishedAt
      ? [{ run, event }]
      : [],
  );
  const describe = (textOfBox: typeof normalBoxText): string => {
    const texts = events.map(({ run, event }) => {
      const period = describePeriod(run);
      return {
        title: `${fillPeriod(event.name, period).english}\n${period.english}`,
        text: textOfBox(event, names),
      };
    });
    const different = new Set(texts.map(({ text }) => text));
    return different.size === 1
      ? [...different].join("")
      : texts.map(({ title, text }) => `${title}\n\n${text}`).join("\n\n\n");
  };
  return [
    ...(events.every(({ event }) => hasOriginalText(event.normalBox))
      ? []
      : [{ code: BOX_TEXTS.normal, text: describe(normalBoxText) }]),
    ...(events.every(({ event }) => hasOriginalPremiumText(event.premiumBox))
      ? []
      : [{ code: BOX_TEXTS.premium, text: describe(premiumBoxText) }]),
  ];
};

const textsOf = (run: EventRun, event: CollectingEvent): ReadonlyArray<NewText> => {
  const period = describePeriod(run);
  /** With the dates of this run. Texts that nobody has translated are in English everywhere. */
  const withPeriod = (original: EventText) => {
    const { english, korean } = fillPeriod(original, period);
    return { text: english, korean: korean ?? english };
  };
  const name = withPeriod(event.name);
  const white = (text: string) => `<color=#FFFFFFFF>${text}</color>`;
  return [
    { code: textOf(run, "name"), ...name },
    // The game's own titles are white on the picture as well
    { code: textOf(run, "title"), text: white(name.text), korean: white(name.korean) },
    { code: textOf(run, "item"), ...withPeriod(event.item) },
    { code: textOf(run, "description"), ...withPeriod(event.description) },
    { code: textOf(run, "help"), ...withPeriod(event.help) },
  ];
};

/**
 * The texts of all events but those with missions, which go into one table with everything else that players can read.
 * Events with missions make theirs together with their rows.
 */
export const eventTexts = (publication: Publication): ReadonlyArray<NewText> => {
  const runs = runsIn(publication);
  return [
    ...runs.flatMap(({ run, event }) => {
      switch (event.kind) {
        case "collecting":
          return textsOf(run, event);
        case "star_pass":
          return passTexts(run, event);
        case "calendar":
          return calendarTexts(run, event);
        case "missions":
          return [];
      }
    }),
    ...boxTexts(publication),
    ...(runs.some(({ event }) => event.kind === "star_pass") ? PASS_CORRECTIONS : []),
  ];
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
  // The game never reads these two, and always shows the same texts
  DescLocale1: BOX_TEXTS.normal,
  DescLocale2: BOX_TEXTS.premium,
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

/**
 * Adds a row for each run to the game's list of events, and its rows to the tables for its kind. Attendance calendars
 * are not in that list, and have a file of their own.
 */
export const eventEdits = (
  publication: Publication,
  tools: Tools & { readonly passLooks: PassLooks },
): ReadonlyArray<Edit> => {
  const { addressOf } = tools;
  const numbers = new Map(numberedRuns(publication).map((numbered) => [numbered.run.id, numbered]));
  const runs = runsIn(publication);
  const rows = runs.flatMap(({ run, event }) => {
    const nothing = { collecting: [], missions: [] };
    switch (event.kind) {
      case "collecting":
        return {
          ...nothing,
          listed: listedRow(run, event, addressOf),
          collecting: [collectingRow(run, event, addressOf)],
        };
      case "missions":
        return {
          ...nothing,
          ...missionEventRows(publication, run, event, numbers.get(run.id), tools),
        };
      case "star_pass":
        return { ...nothing, listed: listedPass(run, event, tools) };
      case "calendar":
        return [];
    }
  });
  const passes = runs.flatMap(({ run, event }) =>
    event.kind === "star_pass" ? [{ run, pass: event }] : [],
  );
  return [
    { table: "emt", edit: (before) => [...before, ...rows.map(({ listed }) => listed)] },
    { table: "cet", edit: (before) => [...before, ...rows.flatMap((row) => row.collecting)] },
    { table: "emd", edit: (before) => [...before, ...rows.flatMap((row) => row.missions)] },
    ...passEdits(publication, passes, tools),
  ];
};
