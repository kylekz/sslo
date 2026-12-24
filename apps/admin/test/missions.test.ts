import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import {
  type MissionEventDesign,
  MissionEventLibrary,
} from "@/lib/server/missionEventLibrary.server";
import { MissionLibrary, type RegularMissionDesign } from "@/lib/server/missionLibrary.server";
import { Pictures } from "@/lib/server/pictures.server";
import { assert, layer } from "@effect/vitest";
import { FIRST_NEW_EVENT } from "@sslo/content/events";
import { FIRST_NEW_MISSION, missionsIn } from "@sslo/content/missions";
import { NEW_GOALS } from "@sslo/content/missionTexts";
import { ORIGINAL_MISSIONS } from "@sslo/content/regularMissions";
import { Database } from "@sslo/database/Database";
import {
  contentRevisions,
  eventMissions,
  missionEvents,
  missionTabs,
  regularMissions,
} from "@sslo/database/schema";
import { eq, sql } from "drizzle-orm";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { addAdmin, png, reasonOf, TestPanel } from "./TestPanel.ts";

const text = (english: string) => ({ english, korean: null });
const reward = { kind: "currency", currency: "diamond", quantity: 10 } as const;

const OLD_EVENT = 8;
const HI_HIGH = 1;
const NOT_IN_THE_GAME = 99;

/** An event of the original game with one mission, and the daily missions. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  yield* db.insert(missionEvents).values({
    code: OLD_EVENT,
    name: "Play Missions",
    help: "{period}",
    banner: "/play.png",
    footer: "/play.png",
    backdrop: "/play.png",
    footerTitle: "Reward",
  });
  yield* db.insert(missionTabs).values({
    eventCode: OLD_EVENT,
    position: 1,
    title: "Mission 1",
    description: "Play!",
    background: "/tab.png",
  });
  yield* db.insert(eventMissions).values({
    code: 233,
    eventCode: OLD_EVENT,
    tab: 1,
    position: 1,
    title: "Song Clear",
    text: "Clear song 5 times",
    goal: NEW_GOALS.songs,
    reward,
  });
  yield* db.insert(regularMissions).values(
    ORIGINAL_MISSIONS.map(({ title, text: words, ...mission }, position) => ({
      ...mission,
      position,
      title: title.english,
      koreanTitle: title.korean,
      text: words.english,
      koreanText: words.korean,
    })),
  );
});

const mission = (code: number | null, words: string) => ({
  code,
  title: text("Song Clear"),
  text: text(words),
  goal: NEW_GOALS.songs,
  reward,
  link: null,
});

const design = Effect.gen(function* () {
  const pictures = yield* Pictures;
  const banner = yield* pictures.save("eventBanner", png("eventBanner", 1));
  const tab = {
    title: text("Mission 1"),
    description: text("Play!"),
    background: yield* pictures.save("eventTab", png("eventTab", 2)),
  };
  return {
    name: { english: "Welcome Missions", korean: "환영" },
    help: text("{period}"),
    banner,
    footer: banner,
    backdrop: yield* pictures.save("eventBackdrop", png("eventBackdrop", 3)),
    footerTitle: text("Reward"),
    tabs: [
      { ...tab, missions: [mission(null, "One"), mission(null, "Two")] },
      { ...tab, title: text("Mission 2"), missions: [mission(null, "Three")] },
    ],
  } satisfies MissionEventDesign;
}).pipe(Effect.orDie);

const wordsAndCodes = (event: Parameters<typeof missionsIn>[0] | undefined) =>
  event === undefined
    ? []
    : missionsIn(event).map(({ mission: { code, text: words }, tab }) => [
        code,
        tab,
        words.english,
      ]);

const JANUARY = { startsAt: "2027-01-05T14:00", endsAt: "2027-01-19T14:00" };

layer(TestPanel)("Events with missions", (it) => {
  it.effect("keep the numbers of missions, and never give one twice", () =>
    Effect.gen(function* () {
      yield* addOriginals;
      const library = yield* MissionEventLibrary;
      const admin = yield* addAdmin("Maker");
      const first = yield* design;
      const code = yield* library.create(admin, first);
      assert.strictEqual(code, FIRST_NEW_EVENT);
      const [one, two, three] = [0, 1, 2].map((index) => FIRST_NEW_MISSION + index);
      const created = yield* library.find(code);
      assert.deepStrictEqual(wordsAndCodes(created), [
        [one, 1, "One"],
        [two, 1, "Two"],
        [three, 2, "Three"],
      ]);
      assert.deepInclude(created, { canDelete: true, name: first.name, banner: first.banner });

      // The second tab moves to the front, one mission leaves and another one comes
      const [tab, other] = created?.tabs ?? [];
      if (created === undefined || tab === undefined || other === undefined)
        return assert.fail("the event has two tabs");
      const kept = tab.missions.slice(0, 1);
      yield* library.change(admin, code, {
        ...created,
        tabs: [other, { ...tab, missions: [mission(null, "Four"), ...kept] }],
      });
      const changed = yield* library.find(code);
      assert.deepStrictEqual(wordsAndCodes(changed), [
        [three, 1, "Three"],
        [FIRST_NEW_MISSION + 3, 2, "Four"],
        [one, 2, "One"],
      ]);

      // The newest mission leaves, and its number stays unused
      yield* library.change(admin, code, { ...created, tabs: [{ ...tab, missions: kept }] });
      yield* library.change(admin, code, {
        ...created,
        tabs: [{ ...tab, missions: [...kept, mission(null, "Five")] }],
      });
      assert.deepStrictEqual(wordsAndCodes(yield* library.find(code)), [
        [one, 1, "One"],
        [FIRST_NEW_MISSION + 4, 1, "Five"],
      ]);
    }),
  );

  it.effect("can start as a copy, with missions of their own", () =>
    Effect.gen(function* () {
      const library = yield* MissionEventLibrary;
      const admin = yield* addAdmin("Copier");
      const pictures = yield* design;
      const old = yield* library.find(OLD_EVENT);
      if (old === undefined) return assert.fail("the event is there");
      assert.isFalse(old.canDelete);
      // Tests have no files of the game, so the pictures of the original count as missing
      assert.strictEqual(yield* reasonOf(library.create(admin, old)), "unusable_picture");
      const { banner, footer, backdrop, tabs } = pictures;
      const background = tabs[0]?.background ?? "";
      const code = yield* library.create(admin, {
        ...old,
        banner,
        footer,
        backdrop,
        tabs: old.tabs.map((tab) => ({ ...tab, background })),
      });
      assert.notInclude(JSON.stringify(wordsAndCodes(yield* library.find(code))), "233");
      assert.deepStrictEqual(wordsAndCodes(yield* library.find(OLD_EVENT)), [
        [233, 1, "Clear song 5 times"],
      ]);
      yield* library.remove(admin, code);
      assert.isUndefined(yield* library.find(code));
    }),
  );

  it.effect("run next to others, but not twice at once", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* MissionEventLibrary;
      const admin = yield* addAdmin("Planner");
      const run = { kind: "missions", ...JANUARY } as const;
      yield* editor.addEvent(admin, { ...run, event: OLD_EVENT });
      yield* editor.addEvent(admin, { ...run, event: FIRST_NEW_EVENT });
      const again = editor.addEvent(admin, { ...run, event: OLD_EVENT });
      assert.strictEqual(yield* reasonOf(again), "event_is_on");
      assert.strictEqual(yield* reasonOf(library.remove(admin, FIRST_NEW_EVENT)), "event_is_used");
      const { draft, version, waiting } = yield* editor.read();
      assert.deepStrictEqual(waiting, []);
      assert.strictEqual(draft.events.length, 2);
      yield* editor.publish(admin, version);
      const { catalog } = yield* (yield* Draft).live;
      assert.deepStrictEqual(
        catalog.events.map(({ code }) => code),
        [OLD_EVENT, FIRST_NEW_EVENT],
      );
    }),
  );

  it.effect("wait while they name something that players do not have", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* MissionEventLibrary;
      const admin = yield* addAdmin("Early");
      const before = yield* library.find(FIRST_NEW_EVENT);
      if (before === undefined) return assert.fail("the event is there");
      const withSong = (song: number): MissionEventDesign => ({
        ...before,
        tabs: before.tabs.map((tab) => ({
          ...tab,
          missions: tab.missions.map((old) => ({
            ...old,
            goal: { ...NEW_GOALS.songs, songs: { kind: "song", song } },
          })),
        })),
      });
      yield* library.change(admin, FIRST_NEW_EVENT, withSong(NOT_IN_THE_GAME));
      const { waiting, changes } = yield* editor.read();
      assert.deepStrictEqual(waiting, [
        { kind: "event", name: "Welcome Missions", missions: ["One", "Five"] },
      ]);
      assert.deepStrictEqual(changes, []);
      yield* library.change(admin, FIRST_NEW_EVENT, withSong(HI_HIGH));
      assert.deepStrictEqual((yield* editor.read()).changes, [
        { kind: "event_changed", name: "Welcome Missions" },
      ]);
    }),
  );
});

const DAILY = {
  period: "daily",
  use: "always",
  title: text("Card Purchase"),
  text: text("Purchase {count} cards"),
  goal: { kind: "purchases", count: 3 },
  reward,
  link: null,
} as const satisfies RegularMissionDesign;

layer(TestPanel)("Daily and weekly missions in the panel", (it) => {
  it.effect("change nothing by themselves, also after a publication from before they existed", () =>
    Effect.gen(function* () {
      const { db } = yield* Database;
      yield* addOriginals;
      yield* db.update(contentRevisions).set({
        content: sql`${contentRevisions.content} - 'missionPool'`,
        catalog: sql`${contentRevisions.catalog} - 'missions'`,
      });
      assert.deepStrictEqual((yield* (yield* ContentEditor).read()).changes, []);
      const list = yield* (yield* MissionLibrary).list();
      assert.strictEqual(list.length, 10);
      assert.isTrue(list.every(({ canDelete }) => !canDelete));
    }),
  );

  it.effect("can be new, change, and leave the game", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const library = yield* MissionLibrary;
      const admin = yield* addAdmin("Daily");
      const code = yield* library.create(admin, DAILY);
      assert.strictEqual(code, FIRST_NEW_MISSION);
      const spare = yield* library.create(admin, { ...DAILY, use: "never" });
      const [first] = ORIGINAL_MISSIONS;
      if (first === undefined) return assert.fail("there are missions");
      const { code: old, ...original } = first;
      yield* library.change(admin, old, { ...original, use: "never" });
      yield* editor.edit(admin, (draft) =>
        Effect.succeed({ ...draft, missionPool: { daily: 1, weekly: 0 } }),
      );
      const { changes, version } = yield* editor.read();
      assert.deepStrictEqual(changes, [
        { kind: "mission_pool", from: { daily: 0, weekly: 0 }, to: { daily: 1, weekly: 0 } },
        { kind: "mission_removed", name: "Clear any song by {group} (any difficulty)" },
        { kind: "mission_added", name: "Purchase {count} cards" },
      ]);
      yield* TestClock.adjust("1 minute");
      yield* editor.publish(admin, version);

      // Players may have progress in it now
      assert.strictEqual(yield* reasonOf(library.remove(admin, code)), "is_live");
      yield* library.remove(admin, spare);
      const next = yield* library.create(admin, DAILY);
      assert.isAbove(next, spare);
      const { db } = yield* Database;
      assert.strictEqual(yield* db.$count(regularMissions, eq(regularMissions.code, spare)), 0);
    }),
  );
});
