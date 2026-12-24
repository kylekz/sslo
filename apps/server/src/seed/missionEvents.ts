import { PERIOD } from "@sslo/content/events";
import { COUNT, type EventGoal, type MissionLink } from "@sslo/content/missions";
import { Database } from "@sslo/database/Database";
import { eventMissions, missionEvents, missionTabs } from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { MISSIONS } from "../content/missionTables.ts";
import { prizeOfEventMission } from "../economy/originalPrizes.ts";
import { Condition, goalOf } from "../missions/originalGoals.ts";
import { pathOf } from "./collectibles.ts";
import type { ContentKind } from "./kinds.ts";

const EventRow = Schema.Struct({
  code: Schema.Int,
  eventType: Schema.Int,
  eventCode: Schema.Int,
  eventNameLocale: Schema.Int,
  helpDescLocale: Schema.Int,
  eventImageMain: Schema.String,
  eventImageTail: Schema.NullOr(Schema.String),
  eventImageTailbg: Schema.NullOr(Schema.String),
});

const MissionRow = Schema.Struct({
  code: Schema.Int,
  eventCode: Schema.Int,
  /** The tab, counted from 1. */
  groupCode: Schema.Int,
  orderIndex: Schema.Int,
  tabTitleLocale: Schema.NullOr(Schema.Int),
  missionDescLocale: Schema.NullOr(Schema.Int),
  backgroundImage: Schema.NullOr(Schema.String),
  titleLocale: Schema.Int,
  descLocale: Schema.Int,
  conditionCode: Schema.Int,
  /** How often. 0 for the row after the last tab, which has the title of the last page. */
  value: Schema.Int,
  item: Schema.Int,
  rewardQuantity: Schema.Int,
  uri: Schema.NullOr(Schema.String),
});
type MissionRow = typeof MissionRow.Type;

export const TextRow = Schema.Struct({
  code: Schema.Int,
  enUS: Schema.NullOr(Schema.String),
  koKR: Schema.NullOr(Schema.String),
});

const MemberRow = Schema.Struct({
  code: Schema.Int,
  group: Schema.Int,
  localeName: Schema.Int,
  /** Tells the cards of a solo artist apart. */
  position: Schema.NullOr(Schema.Int),
});

const CardRow = Schema.Struct({ code: Schema.Int, theme: Schema.Int, artistID: Schema.Int });

const ENGLISH_DAY = String.raw`[A-Z][a-z]+\.? \d+ ?\([A-Z][a-z]+\)`;
const KOREAN_DAY = String.raw`\d+\. ?\d+\.? ?\(.\)`;
/** Such as "Dec 15 (Thu) ~ Jan 5 (Thu) 2 PM KST", and the same in Korean. */
export const PERIODS = new RegExp(
  `${ENGLISH_DAY} ?~ ?${ENGLISH_DAY}(?: \\d+ [AP]M KST)?|${KOREAN_DAY} ?~ ?${KOREAN_DAY}(?: 오[전후] \\d+시)?(?:까지)?`,
);
/** Three events in a row had a week each, and the texts of each one list all three. */
const WEEKS = /(?:(?:Week \d|\d주차) ([^\n]*?: )[^\n]*\n){2}(?:Week \d|\d주차) [^\n]*/;

/**
 * Lines about things that do not exist here: albums that only had the cards of the event until it was over, and limited
 * packs that lacked the latest themes.
 */
const OUTDATED = /\(EVENT\)|updated before|이전에 업데이트/;
const EVENT_ALBUM = / \((?:except event group|이벤트 그룹 제외)\)/;

const cleanHelp = (text: string): string =>
  text
    .replaceAll("\r", "")
    .replace(WEEKS, `$1${PERIOD}`)
    .replace(PERIODS, PERIOD)
    .split(/\n(?=※)/)
    .filter((line) => !OUTDATED.test(line))
    .join("\n")
    .trim();

/**
 * Missions with the English text of the one before them. These are the numbers of texts that say the same as their
 * condition and their Korean text.
 */
const CORRECTED_TEXTS: ReadonlyMap<number, number> = new Map([
  [944, 70_102_107],
  [945, 70_102_108],
  [946, 70_102_109],
  [947, 70_102_110],
  [948, 70_102_111],
]);

const LIMITED_TABS = new Set([101, 102, 103, 105, 108]);

const Uri = Schema.Struct({
  host: Schema.Literals(["selectmusic", "store", "inventory"]),
  menu: Schema.NullOr(Schema.NumberFromString),
  group: Schema.NullOr(Schema.NumberFromString),
  music: Schema.NullOr(Schema.NumberFromString),
  difficult: Schema.NullOr(Schema.Literals(["0", "1", "2"])),
});

const DIFFICULTIES = { 0: 0, 1: 1, 2: 2 } as const;

/** Reads a link such as ss://selectmusic?group=1001. Most tabs of the shop that they name do not exist here. */
export const linkOf = (uri: string): MissionLink => {
  const { host, searchParams } = new URL(uri);
  const link = Schema.decodeUnknownSync(Uri)({
    host,
    ...Object.fromEntries(
      ["menu", "group", "music", "difficult"].map((name) => [name, searchParams.get(name)]),
    ),
  });
  switch (link.host) {
    case "inventory":
      return { kind: "cards" };
    case "store":
      return {
        kind: "shop",
        tab: LIMITED_TABS.has(link.menu ?? 0) ? "limited_packs" : "card_packs",
      };
    case "selectmusic":
      return {
        kind: "songs",
        songs:
          link.music !== null
            ? { kind: "song", song: link.music }
            : link.group !== null
              ? { kind: "group", group: link.group }
              : { kind: "any" },
        difficulty: link.difficult && DIFFICULTIES[link.difficult],
      };
  }
};

/** Two missions ask for something else than their texts in both languages. There the texts are right. */
const CORRECTED_CARDS: ReadonlyMap<
  number,
  Partial<Extract<EventGoal, { kind: "cards" }>>
> = new Map<number, Partial<Extract<EventGoal, { kind: "cards" }>>>([
  // "Obtain 6 Cards", without a word about prism cards
  [1624, { isPrism: false }],
  // "Obtain '[&]' album ViVi Card", and not one from [#]
  [2451, { cards: { kind: "group", group: 5001, member: 5005 } }],
]);

/** The events of the original game, without their dates. Their missions keep the numbers they had. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const tables = yield* Effect.all({
    list: readTable("emt", EventRow),
    missions: readTable("emd", MissionRow),
    conditions: readTable("mdd", Condition),
    texts: readTable("lcd", TextRow),
    members: readTable("atd", MemberRow),
    cards: readTable("cdd", CardRow),
  });
  const texts = new Map(tables.texts.map((text) => [text.code, text]));
  const conditions = new Map(tables.conditions.map((condition) => [condition.code, condition]));
  const members = new Map(tables.members.map((member) => [member.code, member]));
  const membersOfTheme = Map.groupBy(tables.cards, ({ theme }) => theme);

  const textOf = (code: number | null, clean = (text: string) => text.trim()) => {
    const { enUS, koKR } = texts.get(code ?? 0) ?? {};
    return { english: clean(enUS ?? "Unknown"), korean: koKR == null ? null : clean(koKR) };
  };

  /** The member with the same name and place in the album or theme that a condition names. */
  const memberOf = (
    artist: number,
    { group, theme }: { readonly group?: number; readonly theme?: number },
  ): number => {
    const wanted = members.get(artist);
    const candidates =
      theme === undefined
        ? tables.members.filter((member) => member.group === group)
        : (membersOfTheme.get(theme) ?? []).flatMap(({ artistID }) => members.get(artistID) ?? []);
    const found = candidates.find(
      ({ localeName, position }) =>
        localeName === wanted?.localeName && position === wanted.position,
    );
    if (found === undefined)
      throw new Error(`nobody in group ${group} or theme ${theme} is artist ${artist}`);
    return found.code;
  };

  /** One that asks for all others counts them, so that it still fits if somebody adds a mission. */
  const readGoal = (mission: MissionRow, all: ReadonlyArray<MissionRow>): EventGoal => {
    const condition = conditions.get(mission.conditionCode);
    if (condition === undefined) throw new Error(`mission ${mission.code} has no condition`);
    const goal = goalOf(condition, mission.value, memberOf);
    if (goal.kind === "cards") return { ...goal, ...CORRECTED_CARDS.get(mission.code) };
    if (goal.kind !== "missions") return goal;
    const others = all.filter((other) => {
      const type = conditions.get(other.conditionCode);
      return goal.of === "tab"
        ? other.groupCode === mission.groupCode && type?.type !== condition.type
        : type?.type !== condition.type || type.conditionScript !== null;
    });
    return { ...goal, count: others.length === mission.value ? "all" : mission.value };
  };

  const byEvent = Map.groupBy(tables.missions, ({ eventCode }) => eventCode);
  for (const event of tables.list.filter(({ eventType }) => eventType === MISSIONS)) {
    const rows = byEvent.get(event.eventCode) ?? [];
    const missions = rows
      .filter(({ value }) => value > 0)
      .sort((one, other) => one.groupCode - other.groupCode || one.orderIndex - other.orderIndex);
    const lastPage = textOf(rows.find(({ value }) => value === 0)?.tabTitleLocale ?? null);
    const banner = pathOf(event.eventImageMain);
    // Two names go on with what their banner says
    const name = textOf(event.eventNameLocale, (text) => text.trim().replace(/\n[^]*/, ""));
    const help = textOf(event.helpDescLocale, cleanHelp);
    yield* db.insert(missionEvents).values({
      code: event.eventCode,
      name: name.english,
      koreanName: name.korean,
      help: help.english,
      koreanHelp: help.korean,
      banner,
      footer: event.eventImageTail === null ? banner : pathOf(event.eventImageTail),
      backdrop: event.eventImageTailbg === null ? banner : pathOf(event.eventImageTailbg),
      footerTitle: lastPage.english,
      koreanFooterTitle: lastPage.korean,
    });
    const tabs = missions.filter(({ tabTitleLocale }) => tabTitleLocale !== null);
    yield* db.insert(missionTabs).values(
      tabs.map(({ groupCode, tabTitleLocale, missionDescLocale, backgroundImage }) => {
        const title = textOf(tabTitleLocale);
        const description = textOf(missionDescLocale, (text) =>
          text.replace(EVENT_ALBUM, "").trim(),
        );
        return {
          eventCode: event.eventCode,
          position: groupCode,
          title: title.english,
          koreanTitle: title.korean,
          description: description.english,
          koreanDescription: description.korean,
          background: backgroundImage === null ? banner : pathOf(backgroundImage),
        };
      }),
    );
    yield* db.insert(eventMissions).values(
      missions.map((mission, index) => {
        const goal = readGoal(mission, missions);
        const isAll = goal.kind === "missions" && goal.count === "all";
        const count = `${mission.value}`;
        const title = textOf(mission.titleLocale);
        const text = textOf(CORRECTED_TEXTS.get(mission.code) ?? mission.descLocale, (words) =>
          isAll ? words.trim().replace(count, COUNT) : words.trim(),
        );
        const first = missions.findIndex(({ groupCode }) => groupCode === mission.groupCode);
        return {
          code: mission.code,
          eventCode: event.eventCode,
          tab: mission.groupCode,
          position: index - first + 1,
          title: title.english,
          koreanTitle: title.korean,
          text: text.english,
          koreanText: text.korean,
          goal,
          reward: prizeOfEventMission(mission),
          link: mission.uri === null ? null : linkOf(mission.uri),
        };
      }),
    );
  }
});

export const missions = {
  name: "mission events",
  tables: [missionEvents, missionTabs, eventMissions],
  addOriginals,
} satisfies ContentKind;
