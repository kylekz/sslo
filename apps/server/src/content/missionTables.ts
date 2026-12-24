import { describePeriod, type EventRun, gameCodeOf } from "@sslo/content/events";
import { momentOf, startOfDay } from "@sslo/content/koreanDays";
import {
  COUNT,
  type MissionEvent,
  type MissionLink,
  missionsIn,
  type RegularMission,
  type SongScope,
  TODAYS_GROUP,
  TODAYS_SONG,
} from "@sslo/content/missions";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { Equal } from "effect";
import type { Revision } from "./LiveContent.ts";
import type { NumberedRun } from "./missionNumbers.ts";
import type { RewardLooks } from "./rewardLooks.ts";
import { type AddressOf, change, type Columns, type Edit, type Row } from "./tables.ts";
import { fill, fillPeriod, type TextBook } from "./textBook.ts";

/** What rows are made with. */
export type Tools = {
  readonly addressOf: AddressOf;
  readonly texts: TextBook;
  readonly looks: RewardLooks;
};

/** The game's number for events with missions in its list of all kinds. */
export const MISSIONS = 2;

/** New texts of missions start here, above all others. */
const FIRST_TEXTS = {
  /** By the game's number for a run of an event or a star pass, with room for a thousand each. */
  event: 450_000_000,
  regular: 490_000_000,
};
const TEXTS_IN_EVENT = 1_000;
const TEXTS_IN_MISSION = 10;

/**
 * Rows of `mdd`, which hold the conditions of the original missions. The game never checks one. It only looks at the
 * kind of daily and weekly missions, to fill in their text and to choose what "Go" does.
 */
const CONDITIONS = {
  /** Shows the number, and opens the link. */
  plain: 10_000,
  groupOfTheDay: 106,
  songOfTheDay: 107,
  /** These show a message instead of opening a link. */
  daily: 105,
  dailySets: 10_005,
  weekly: 10_006,
};

/** The tabs of the shop. The first one only shows while a limited theme is on sale. */
export const SHOP_TABS = { limited: 101, packs: 2000 };

/** For the missions of star passes, whose conditions the game does not check either. */
export const PLAIN_CONDITION = CONDITIONS.plain;

type Content = Pick<Revision, "content" | "publishedAt">;

/** Gives the texts of the missions in a run their numbers. */
export const textsOfRun = (texts: TextBook, run: EventRun) =>
  texts.from(FIRST_TEXTS.event + gameCodeOf(run) * TEXTS_IN_EVENT);

/** Whether some limited theme is on sale during these times. */
export const isThemeOn = ({ content }: Content, from: number, to: number): boolean =>
  content.themes.some(
    ({ startsOn, endsOn }) => startOfDay(startsOn) < to && from < startOfDay(endsOn),
  );

const songListUri = (query: Readonly<Record<string, number | null>>): string => {
  const parts = Object.entries(query).filter(([, value]) => value !== null);
  const text = parts.map(([name, value]) => `${name}=${value}`).join("&");
  return text === "" ? "ss://selectmusic" : `ss://selectmusic?${text}`;
};

/** Opens the list of songs at some of them. */
export const songsUri = (songs: SongScope, difficult: number | null = null): string => {
  switch (songs.kind) {
    case "any":
      return songListUri({ difficult });
    case "group":
      return songListUri({ group: songs.group, difficult });
    case "song":
      return songListUri({ music: songs.song, difficult });
  }
};

export const uriOf = (link: MissionLink | null, hasLimitedPacks: boolean): string | null => {
  switch (link?.kind) {
    case undefined:
      return null;
    case "cards":
      return "ss://inventory";
    case "shop":
      return `ss://store?menu=${link.tab === "limited_packs" && hasLimitedPacks ? SHOP_TABS.limited : SHOP_TABS.packs}`;
    case "songs_of_the_day":
      return songListUri({});
    case "songs":
      return songsUri(link.songs, link.difficulty);
  }
};

/** The row that a run of an event has in the game's list of all events, and those of its missions. */
export const missionEventRows = (
  revision: Content,
  run: EventRun,
  event: MissionEvent,
  numbers: Pick<NumberedRun, "first" | "last"> | undefined,
  { addressOf, texts, looks }: Tools,
) => {
  const gameCode = gameCodeOf(run);
  const numberOf = textsOfRun(texts, run);
  const period = describePeriod(run);
  const [startsAt, endsAt] = [momentOf(run.startsAt), momentOf(run.endsAt)];
  const hasLimitedPacks = isThemeOn(revision, startsAt, endsAt);
  const banner = addressOf(event.banner);
  const listed: Row = {
    code: gameCode,
    eventType: MISSIONS,
    eventCode: gameCode,
    eventGroupCode: null,
    eventPeriod: null,
    eventNameLocale: numberOf(fillPeriod(event.name, period)),
    helpDescLocale: numberOf(fillPeriod(event.help, period)),
    eventImageMain: banner,
    eventImageHead: banner,
    eventImageTail: addressOf(event.footer),
    eventImageTailbg: addressOf(event.backdrop),
    eventStartAt: startsAt,
    eventEndAt: endsAt,
    eventItemEndAt: endsAt,
    orderIndex: gameCode,
  };

  const places = new Map<number, number>();
  const missions = missionsIn(event).map(({ mission, tab, count }, index): Row => {
    const place = (places.get(tab) ?? 0) + 1;
    places.set(tab, place);
    // The first row of a tab also has its title, its description and its background
    const page = place === 1 ? event.tabs[tab - 1] : undefined;
    return {
      code: (numbers?.first ?? 0) + index,
      eventCode: gameCode,
      groupCode: tab,
      orderIndex: place,
      priorMission: null,
      tabTitleLocale: page === undefined ? null : numberOf(page.title),
      missionDescLocale: page === undefined ? null : numberOf(fillPeriod(page.description, period)),
      backgroundImage: page === undefined ? null : addressOf(page.background),
      titleLocale: numberOf(mission.title),
      descLocale: numberOf(fill(mission.text, COUNT, count.toLocaleString("en"))),
      conditionCode: CONDITIONS.plain,
      value: count,
      uri: uriOf(mission.link, hasLimitedPacks),
      ...looks(mission.reward, numberOf),
    };
  });
  /** Without it, the game cannot open the page. Its last tab only has a title, and shows the picture at the end. */
  const last: Row = {
    code: numbers?.last ?? 0,
    eventCode: gameCode,
    groupCode: event.tabs.length + 1,
    orderIndex: 1,
    priorMission: null,
    tabTitleLocale: numberOf(event.footerTitle),
    missionDescLocale: null,
    backgroundImage: null,
    titleLocale: 0,
    descLocale: 0,
    conditionCode: 0,
    value: 0,
    uri: null,
    item: 0,
    itemIcon: 0,
    itemName: 0,
    rewardQuantity: 0,
  };
  // Also makes the texts of runs that have ended, so that a publication without news does not change the texts
  return { listed, missions: numbers === undefined ? [] : [...missions, last] };
};

const conditionOf = ({ goal, period }: RegularMission): number => {
  if (goal.kind === "missions") return CONDITIONS[period];
  if (goal.kind === "daily_sets") return CONDITIONS.dailySets;
  if (goal.kind !== "songs") return CONDITIONS.plain;
  if (goal.songs.kind === "group_of_the_day") return CONDITIONS.groupOfTheDay;
  return goal.songs.kind === "song_of_the_day" ? CONDITIONS.songOfTheDay : CONDITIONS.plain;
};

/** The game fills these in itself, with the names of the group and the song that the server sends. */
const TODAYS_URIS = new Map([
  [CONDITIONS.groupOfTheDay, "ss://selectmusic?group={0}"],
  [CONDITIONS.songOfTheDay, "ss://selectmusic?music={0}"],
]);

const PERIODS = { daily: 0, weekly: 1 };

/** Changes the daily and weekly missions in the game, unless they are still the original ones. */
export const regularMissionEdits = (
  { content, catalog, publishedAt }: Content & Pick<Revision, "catalog">,
  { texts, looks }: Tools,
): ReadonlyArray<Edit> => {
  if (Equal.equals(catalog.missions, ORIGINAL_MISSIONS)) return [];
  const originals = new Map(ORIGINAL_MISSIONS.map((mission) => [mission.code, mission]));
  const hasLimitedPacks = isThemeOn({ content, publishedAt }, publishedAt, Infinity);
  const columns = new Map(
    catalog.missions.map((mission, orderIndex): [number, Columns] => {
      const { code, period, goal, title, text, link } = mission;
      if (Equal.equals(originals.get(code), mission)) return [code, { orderIndex }];
      const numberOf = texts.from(FIRST_TEXTS.regular + code * TEXTS_IN_MISSION);
      const conditionCode = conditionOf(mission);
      const todaysUri = TODAYS_URIS.get(conditionCode);
      // The game puts the names into a text for today's group and song, and the number into all others
      const named = fill(fill(text, TODAYS_GROUP, "{0}"), TODAYS_SONG, "{1}");
      const counted = fill(named, COUNT, goal.count.toLocaleString("en"));
      return [
        code,
        {
          type: PERIODS[period],
          value: goal.count,
          titleLocale: numberOf(title),
          descLocale:
            (todaysUri === undefined ? texts.find(fill(named, COUNT, "{0}")) : undefined) ??
            numberOf(counted),
          orderIndex,
          uri: todaysUri ?? uriOf(link, hasLimitedPacks),
          conditionCode,
          ...looks(mission.reward, numberOf),
        },
      ];
    }),
  );
  return [
    {
      table: "mss",
      edit: (rows) => {
        const known = new Set(rows.map(({ code }) => code));
        return [
          ...rows.map((row) => change(row, columns.get(row.code) ?? {})),
          ...[...columns].flatMap(([code, added]) => (known.has(code) ? [] : [{ ...added, code }])),
        ];
      },
    },
  ];
};
