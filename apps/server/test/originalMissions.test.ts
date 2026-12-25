import { assert, describe, it, layer } from "@effect/vitest";
import { availabilityIn } from "@sslo/content/availability";
import { catalogNames } from "@sslo/content/boxes";
import { type GameCatalog, themesIn } from "@sslo/content/catalog";
import { describePeriod, gameCodeOf, PERIOD } from "@sslo/content/events";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { type EventGoal, type MissionEvent, missionsIn } from "@sslo/content/missions";
import { englishPath } from "@sslo/content/pictures";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { readCatalog } from "@sslo/database/catalog";
import { Effect, Schema } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eventEdits } from "../src/content/eventTables.ts";
import { MISSIONS } from "../src/content/missionTables.ts";
import { makePassLooks, makeRewardLooks } from "../src/content/rewardLooks.ts";
import { Rows } from "../src/content/tables.ts";
import { makeTextBook } from "../src/content/textBook.ts";
import { prizeOfEventMission } from "../src/economy/originalPrizes.ts";
import { Condition, goalOf } from "../src/missions/originalGoals.ts";
import { publish } from "./originalCatalog.ts";
import { doMission } from "./playMissions.ts";
import {
  CustomApp,
  hasCustomSeed,
  hasGameFiles,
  newPlayer,
  resultOf,
  RetailApp,
  RewardList,
  type TestPlayer,
} from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");

const readFile = <A, I>(path: string, schema: Schema.Codec<A, I>): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    readFileSync(join(REPOSITORY, path), "utf8"),
  );
/** The dump is the game as it was. What the toolkit corrected does not matter here. */
const table = <A, I>(name: string, row: Schema.Codec<A, I>): ReadonlyArray<A> =>
  hasGameFiles ? readFile(`content/dump/tables/${name}.json`, Schema.Array(row)) : [];

const BE_HONEST = 3;
/** The English name of this theme is that of another one, "You and Me". */
const FAIRY_TALE = 19_003;
const LAST = 99;

/** Five missions had the English text of the one before them. */
const CORRECTED_TEXTS = new Set([944, 945, 946, 947, 948]);

/** Missions of the third star pass that count upgrades by their condition, but not by their text. */
const WITHOUT_UPGRADES = new Set([171, 176, 181, 186, 191, 196, 201]);

const Text = Schema.NullOr(Schema.String);
const texts = new Map(
  table("LocaleData", Schema.Struct({ code: Schema.Int, enUS: Text, koKR: Text })).map((row) => [
    row.code,
    row,
  ]),
);
const textOf = (code: number | null) => texts.get(code ?? 0)?.enUS?.trim() ?? "";

const OriginalMission = Schema.Struct({
  code: Schema.Int,
  eventCode: Schema.Int,
  groupCode: Schema.Int,
  value: Schema.Int,
  descLocale: Schema.Int,
  titleLocale: Schema.Int,
  conditionCode: Schema.Int,
  item: Schema.Int,
  itemIcon: Schema.Int,
  itemName: Schema.Int,
  rewardQuantity: Schema.Int,
});
const originals = table("EventMissionData", OriginalMission).filter(({ value }) => value > 0);
const byCode = new Map(originals.map((mission) => [mission.code, mission]));

const isMissionEvent = (event: GameCatalog["events"][number]): event is MissionEvent =>
  event.kind === "missions";
const readEvents = Effect.map(readCatalog(), ({ catalog }) => ({
  catalog,
  events: catalog.events.filter(isMissionEvent),
}));

/** What a text of the original game asks for, read from its words. */
const readText = (text: string) => ({
  stars: /3 stars/i.test(text),
  hard: /hard mode/i.test(text),
  normal: /normal mode/i.test(text),
  noGoods: /0 good/i.test(text),
  superPerfects: /200 or more S\.Perfect/i.test(text),
  score: Number(/([\d,]+) or higher score/.exec(text)?.[1]?.replaceAll(",", "") ?? 0),
  grade: Math.max(
    "CBASR".indexOf(/([BASR])(?:~R)? Grade/i.exec(text)?.[1]?.toUpperCase() ?? "C"),
    0,
  ),
  prism: /prism/i.test(text),
  withoutUpgrades: /upgrade not included/i.test(text),
  withUpgrades: /upgrade included/i.test(text),
  distinct: /without duplicates/i.test(text),
  attempt: /attempt/i.test(text),
});

/** The same words for what the server counts. */
const readGoal = (goal: EventGoal): Partial<ReturnType<typeof readText>> => {
  switch (goal.kind) {
    case "songs":
      return {
        stars: goal.maxMisses === 0,
        hard: goal.difficulty === 2,
        normal: goal.difficulty === 1,
        noGoods: goal.maxGoods === 0,
        superPerfects: goal.minSuperPerfects === 200,
        score: goal.minScore ?? 0,
      };
    case "cards":
      return { grade: goal.grade, prism: goal.isPrism, distinct: goal.isDistinct };
    case "power_ups":
      return { grade: goal.grade, attempt: !goal.isSuccess };
    default:
      return {};
  }
};

const MissionList = Schema.Array(
  Schema.Struct({
    code: Schema.Int,
    status: Schema.Int,
    progress: Schema.Int,
    progressId: Schema.Int,
  }),
);
const listOf = (player: TestPlayer) =>
  resultOf(player.call("Mission.getEventMissionList"), MissionList);

/** Plays an event from the first mission to the last bonus, and takes every reward. */
const playThrough = Effect.fnUntraced(function* (code: number, nickname: string) {
  const { catalog, events } = yield* readEvents;
  const event = events.find((candidate) => candidate.code === code);
  if (event === undefined) return yield* Effect.die(`there is no event ${code}`);
  const run = {
    id: 1,
    kind: "missions",
    event: code,
    startsAt: "1970-01-01T00:00",
    endsAt: "1970-02-01T00:00",
  } as const;
  yield* publish(
    { ...ORIGINAL_CONTENT, events: [run], lastEventId: 1 },
    { ...catalog, events: [event] },
  );
  const player = yield* newPlayer(nickname);
  const missions = missionsIn(event);
  for (const [index, { mission, count }] of missions.entries()) {
    yield* doMission(player, mission.goal);
    const found = (yield* listOf(player))[index];
    assert.deepInclude(found, { status: 1, progress: count }, mission.text.english);
  }
  for (const { progressId } of yield* listOf(player)) {
    const { reward } = yield* resultOf(
      player.call("Mission.getMissionReward", progressId),
      Schema.Struct({ reward: RewardList }),
    );
    assert.isAbove(reward.length, 0);
  }
  assert.isTrue((yield* listOf(player)).every(({ status }) => status === 2));
  return missions.length;
});

describe.skipIf(!hasGameFiles)("The original missions", () => {
  it("include the daily and weekly ones in the code, and two about ads", () => {
    const ADS = [0, 10];
    // The fan build changed some of them, so this reads them after the corrections
    const rows = readFile(
      "work/catalog/mss.json",
      Schema.Array(
        Schema.Struct({
          code: Schema.Int,
          type: Schema.Int,
          value: Schema.Int,
          item: Schema.Int,
          rewardQuantity: Schema.Int,
          titleLocale: Schema.Int,
          descLocale: Schema.Int,
        }),
      ),
    );
    const found = new Map(rows.map((row) => [row.code, row]));
    assert.deepStrictEqual(
      ORIGINAL_MISSIONS.map(({ code }) => code),
      rows.map(({ code }) => code).filter((code) => !ADS.includes(code)),
    );
    for (const { code, period, goal, reward, title, text } of ORIGINAL_MISSIONS) {
      const row = found.get(code);
      if (row === undefined) return assert.fail(`there is no mission ${code}`);
      assert.deepInclude(row, { type: period === "daily" ? 0 : 1, value: goal.count });
      assert.deepStrictEqual(reward, prizeOfEventMission(row));
      for (const [language, original] of [
        ["english", "enUS"],
        ["korean", "koKR"],
      ] as const) {
        assert.strictEqual(title[language], texts.get(row.titleLocale)?.[original]);
        const named = text[language]?.replace("{group}", "{0}").replace("{song}", "{1}");
        assert.include(
          [named?.replace("{count}", "{0}"), named?.replace("{count}", `${goal.count}`)],
          texts.get(row.descLocale)?.[original],
        );
      }
    }
  });

  it("of star passes are all known as well, and mean what their texts say", () => {
    const conditions = new Map(
      table("MissionDetailData", Condition).map((condition) => [condition.code, condition]),
    );
    const missions = table(
      "PassMissionData",
      Schema.Struct({
        code: Schema.Int,
        conditionCode: Schema.Int,
        value: Schema.Int,
        descLocale: Schema.Int,
      }),
    );
    assert.strictEqual(missions.length, 553);
    for (const { code, conditionCode, value, descLocale } of missions) {
      const condition = conditions.get(conditionCode);
      if (condition === undefined) return assert.fail(`mission ${code} has no condition`);
      const goal = goalOf(condition, value, () => assert.fail("no pass names a member"));
      const text = readText(textOf(descLocale));
      const expected = readGoal(goal);
      assert.deepInclude(text, expected, `${code}: ${textOf(descLocale)}`);
      if (goal.kind === "cards" && !WITHOUT_UPGRADES.has(code))
        assert.strictEqual(goal.includesUpgrades, !text.withoutUpgrades, textOf(descLocale));
    }
  });
});

layer(RetailApp)("The retail seed", (it) => {
  it.effect.skipIf(!hasGameFiles)("knows everything that the 99 original events name", () =>
    Effect.gen(function* () {
      const { catalog, events } = yield* readEvents;
      const { isPossible, hasPrize } = availabilityIn(catalog);
      const missions = events.flatMap((event) =>
        missionsIn(event).map((found) => ({ ...found, event })),
      );
      assert.strictEqual(events.length, 99);
      assert.deepStrictEqual(
        missions.map(({ mission }) => mission.code).toSorted((a, b) => a - b),
        [...byCode.keys()].toSorted((a, b) => a - b),
      );
      for (const { event, mission, tab, count } of missions) {
        const original = byCode.get(mission.code);
        const text = mission.text.english;
        const name = `${event.code}, ${mission.code}: ${text}`;
        assert.isTrue(isPossible(mission) && hasPrize(mission.reward), name);
        assert.deepInclude(original, { eventCode: event.code, groupCode: tab, value: count }, name);
        assert.deepInclude(readText(text), readGoal(mission.goal), name);
        const words = readText(text);
        if (mission.goal.kind === "cards" && (words.withUpgrades || words.withoutUpgrades))
          assert.strictEqual(mission.goal.includesUpgrades, words.withUpgrades, name);
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("names the members, themes, albums and songs of the texts", () =>
    Effect.gen(function* () {
      const { catalog, events } = yield* readEvents;
      const names = catalogNames(catalog);
      const members = new Map(
        catalog.groups.flatMap((group) =>
          group.members.map(({ code, artist }) => [code, names.artist(artist)]),
        ),
      );
      const songs = new Map(catalog.songs.map((song) => [song.code, song]));
      const letters = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9&+#]/g, "");
      for (const { tabs } of events) {
        for (const { description, missions } of tabs) {
          for (const { goal, text } of missions) {
            const around = letters(`${description.english} ${text.english}`);
            const includes = (name = "missing") =>
              assert.include(around, letters(name), `${description.english} ${text.english}`);
            if (goal.kind === "songs") {
              if (goal.songs.kind === "song") {
                // Without the part of the song, such as [Verse 1]. Second verses go by the name of their theme
                const song = songs.get(goal.songs.song);
                const name = letters(song?.name.replace(/\[.*\]|\(.*\)/g, "") ?? "missing");
                const isTheme = themesIn(catalog).some(
                  (theme) => theme.group === song?.group && around.includes(letters(theme.name)),
                );
                assert.isTrue(isTheme || around.includes(name), `${song?.name}: ${around}`);
              }
              if (goal.songs.kind === "group") includes(names.group(goal.songs.group));
            }
            if (
              goal.kind === "cards" &&
              goal.cards.kind !== "any" &&
              goal.cards.kind !== "artist"
            ) {
              includes(
                goal.cards.kind === "theme"
                  ? goal.cards.theme === FAIRY_TALE
                    ? "Fairy Tale"
                    : names.theme(goal.cards.theme)
                  : names.group(goal.cards.group),
              );
              if (goal.cards.member !== null)
                assert.include(
                  letters(text.english),
                  letters(members.get(goal.cards.member) ?? "missing"),
                );
            }
            if (goal.kind === "power_ups" && goal.group !== null) includes(names.group(goal.group));
          }
        }
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("has the dates of a run in the texts, and nothing outdated", () =>
    Effect.gen(function* () {
      const { events } = yield* readEvents;
      for (const { code, help, tabs, name } of events) {
        for (const text of [help.english, help.korean]) {
          // The last event did not name its dates
          assert.strictEqual(text?.split(PERIOD).length, code === LAST ? 1 : 2, `${code}: ${text}`);
          assert.notMatch(text ?? "", /KST|까지|<|>|\(EVENT\)|updated before/, `${code}`);
        }
        const all = [name, ...tabs.flatMap(({ title, description }) => [title, description])];
        assert.notMatch(JSON.stringify(all), /Unknown|event group/);
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("can put all of them into the game at once", () =>
    Effect.gen(function* () {
      const { catalog, events } = yield* readEvents;
      const files = readFile("work/cdn/index.json", Schema.Record(Schema.String, Schema.String));
      const lcd = readFile("work/catalog/lcd.json", Rows.to);
      const emd = readFile("work/catalog/emd.json", Rows.to);
      const book = makeTextBook(lcd);
      const runs = events.map(({ code }, index) => ({
        id: index + 1,
        kind: "missions" as const,
        event: code,
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-01-05T14:00",
      }));
      const edits = eventEdits(
        { content: { ...ORIGINAL_CONTENT, events: runs }, catalog, publishedAt: 0 },
        {
          addressOf: (path) => path,
          texts: book,
          looks: makeRewardLooks(emd, catalogNames(catalog)),
          passLooks: makePassLooks([], []),
        },
      );
      const rowsOf = (name: string) =>
        edits.filter((edit) => edit.table === name).flatMap(({ edit }) => edit([]));

      const listed = rowsOf("emt");
      assert.isTrue(listed.every(({ eventType }) => eventType === MISSIONS));
      const rows = rowsOf("emd");
      assert.strictEqual(rows.length, 2546 + 99);
      assert.strictEqual(new Set(rows.map(({ code }) => code)).size, rows.length);
      assert.isAtMost(Math.max(...rows.map(({ code }) => code)), 32_767);

      // Only the help has other words, because of its dates, and what we left out or corrected
      const known = new Set(lcd.map(({ code }) => code));
      const added = new Map(book.added.map(({ code, text }) => [code, text]));
      assert.isBelow(added.size, 300);
      const numberOf = Schema.decodeUnknownSync(Schema.Int);
      const wordsOf = (code: Schema.Json | undefined) => {
        const number = numberOf(code);
        return added.get(number) ?? textOf(number);
      };

      const [example = {}] = emd;
      const eventOf = new Map(runs.map((run) => [gameCodeOf(run), run.event]));
      const missions = new Map(
        events.flatMap((event) => {
          const own = rows.filter(
            ({ eventCode }) => eventOf.get(numberOf(eventCode)) === event.code,
          );
          return missionsIn(event).map(({ mission }, index) => [mission.code, own[index]] as const);
        }),
      );
      for (const original of originals) {
        const row = missions.get(original.code);
        const name = `${original.eventCode}, ${original.code}`;
        assert.sameMembers(Object.keys(row ?? {}), Object.keys(example), name);
        assert.deepInclude(row, { groupCode: original.groupCode, value: original.value }, name);
        assert.strictEqual(wordsOf(row?.titleLocale), textOf(original.titleLocale), name);
        if (!CORRECTED_TEXTS.has(original.code))
          assert.strictEqual(wordsOf(row?.descLocale), textOf(original.descLocale), name);
        for (const column of ["titleLocale", "descLocale", "itemName"])
          assert.isTrue(known.has(numberOf(row?.[column])), `${name} ${column}`);
        assert.strictEqual(row?.rewardQuantity, original.rewardQuantity, name);
      }
      // The last page of each event
      const last = rows.filter(({ value }) => value === 0);
      assert.deepStrictEqual(
        last.map(({ groupCode }) => groupCode),
        events.map(({ tabs }) => tabs.length + 1),
      );

      const pathOf = Schema.decodeUnknownSync(Schema.String);
      const pictures = [
        ...listed.flatMap(({ eventImageMain, eventImageTail, eventImageTailbg }) =>
          [eventImageMain, eventImageTail, eventImageTailbg].map((path) =>
            englishPath(pathOf(path)),
          ),
        ),
        ...rows.flatMap(({ backgroundImage }) =>
          backgroundImage === null ? [] : [pathOf(backgroundImage)],
        ),
      ];
      assert.deepStrictEqual(
        pictures.filter((path) => files[path]?.endsWith("blank.png") !== false),
        [],
      );
      const period = describePeriod({ startsAt: "2026-12-25T00:00", endsAt: "2027-01-05T14:00" });
      assert.include(wordsOf(listed[0]?.helpDescLocale), period.english);
    }),
  );

  it.effect.skipIf(!hasGameFiles)(
    "has an event that can be played from the first mission to the last bonus",
    () =>
      Effect.gen(function* () {
        // Songs with a score, cards of each member of a theme, power ups, and a wallpaper at the end
        assert.strictEqual(yield* playThrough(BE_HONEST, "HeeJin"), 25);
      }),
    60_000,
  );
});

/** Fills a whole database first, which takes longer while other tests run. */
layer(CustomApp, { timeout: "1 minute" })("The custom seed", (it) => {
  it.effect.skipIf(!hasCustomSeed)("has everything that its events name", () =>
    Effect.gen(function* () {
      const { catalog, events } = yield* readEvents;
      const { isPossible, hasPrize } = availabilityIn(catalog);
      const impossible = events.flatMap((event) =>
        missionsIn(event).flatMap(({ mission }) =>
          isPossible(mission) && hasPrize(mission.reward)
            ? []
            : [`${event.code}, ${mission.code}: ${mission.text.english}`],
        ),
      );
      assert.deepStrictEqual(impossible, []);
    }),
  );

  it.effect.skipIf(!hasCustomSeed)(
    "asks for Chuu wherever it asks for all others of an album",
    () =>
      Effect.gen(function* () {
        const { catalog, events } = yield* readEvents;
        const chuu = catalog.artists.find(({ name }) => name === "Chuu")?.code;
        const themes = new Map(themesIn(catalog).map((theme) => [theme.code, theme]));
        let lists = 0;
        for (const { tabs, code } of events) {
          for (const { missions } of tabs) {
            const goals = missions.flatMap(({ goal }) =>
              goal.kind === "cards" ? [goal.cards] : [],
            );
            const ofTheme = goals.flatMap((cards) =>
              cards.kind === "theme" && cards.member !== null ? [cards] : [],
            );
            const group = catalog.groups.find(
              (candidate) => candidate.code === themes.get(ofTheme[0]?.theme ?? 0)?.group,
            );
            const member = group?.members.find(({ artist }) => artist === chuu);
            if (group === undefined || member === undefined) continue;
            lists++;
            assert.strictEqual(ofTheme.length, group.members.length - 1, `${code}`);
            assert.deepInclude(goals, { kind: "group", group: group.code, member: member.code });
          }
        }
        assert.strictEqual(lists, 48);
      }),
  );

  it.effect.skipIf(!hasCustomSeed)(
    "has an event with Chuu that can be played to the last bonus",
    () =>
      Effect.gen(function* () {
        // One more than in the original game, which the bonus for everything counts too
        assert.strictEqual(yield* playThrough(BE_HONEST, "Chuu"), 26);
      }),
    60_000,
  );
});
