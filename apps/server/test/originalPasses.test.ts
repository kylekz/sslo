import { assert, describe, it, layer } from "@effect/vitest";
import { availabilityIn } from "@sslo/content/availability";
import { catalogNames } from "@sslo/content/boxes";
import { type EventRun, gameCodeOf, PERIOD } from "@sslo/content/events";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { dayAt, minuteAt, momentOf } from "@sslo/content/koreanDays";
import { passOffers } from "@sslo/content/offers";
import {
  allPoints,
  daysToFinish,
  MOST_POINTS,
  passMissions,
  pointsForAll,
  pointsInRun,
  type StarPass,
} from "@sslo/content/passes";
import { englishPath } from "@sslo/content/pictures";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { cards, passProgress } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eventEdits } from "../src/content/eventTables.ts";
import { makePassLooks, makeRewardLooks } from "../src/content/rewardLooks.ts";
import { Rows, type Table } from "../src/content/tables.ts";
import { makeTextBook } from "../src/content/textBook.ts";
import { prizeOfPass } from "../src/economy/originalPrizes.ts";
import { publish } from "./originalCatalog.ts";
import { doMission } from "./playMissions.ts";
import {
  getPlayer,
  hasGameFiles,
  newPlayer,
  resultOf,
  RetailApp,
  RewardList,
  setPlayer,
} from "./TestApp.ts";

const REPOSITORY = join(import.meta.dirname, "../../..");

const readFile = <A, I>(path: string, schema: Schema.Codec<A, I>): A =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))(
    readFileSync(join(REPOSITORY, path), "utf8"),
  );
/** The dump is the game as it was. */
const table = <A, I>(name: string, row: Schema.Codec<A, I>): ReadonlyArray<A> =>
  hasGameFiles ? readFile(`content/dump/tables/${name}.json`, Schema.Array(row)) : [];
const catalogRows = (name: Table) => readFile(`work/catalog/${name}.json`, Rows.to);

const { Int, NullOr } = Schema;
const originals = {
  passes: table(
    "StarPassData",
    Schema.Struct({
      code: Int,
      passMaxTier: Int,
      tierPrice: Int,
      passStartAt: Int,
      passEndAt: Int,
    }),
  ),
  free: table(
    "FreePassRewardData",
    Schema.Struct({
      starPassID: Int,
      passTier: Int,
      passExperience: Int,
      passCumulativeExperience: Int,
      freePassItemIcon: NullOr(Int),
      freePassRewardQuantity: NullOr(Int),
    }),
  ),
  premium: table(
    "PremiumPassRewardData",
    Schema.Struct({
      starPassID: Int,
      passTier: Int,
      premiumPassItemIcon: Int,
      premiumPassQuantity: Int,
      preview: Schema.Boolean,
      previewImage: NullOr(Schema.String),
    }),
  ),
  missions: table(
    "PassMissionData",
    Schema.Struct({
      code: Int,
      starPassID: Int,
      weeklyMissionType: Int,
      dailyMissionType: NullOr(Int),
      orderIndex: Int,
      value: Int,
      rewardQuantity: Int,
      titleLocale: Int,
      descLocale: Int,
    }),
  ),
};
const texts = new Map(
  table("LocaleData", Schema.Struct({ code: Int, enUS: NullOr(Schema.String) })).map(
    ({ code, enUS }) => [code, enUS?.trim() ?? ""],
  ),
);

const isText = Schema.is(Schema.String);

const CHRISTMAS = 1;
/** Its daily missions for Sunday have a 7, which the game never shows. */
const SPRING = 3;

/** How many points the missions gave on the original dates, and how many the last level needs. */
const POINTS = [
  { code: 0, given: 13_450, needed: 10_600 },
  { code: 1, given: 7_050, needed: 4_960 },
  { code: 2, given: 4_750, needed: 3_430 },
  { code: 3, given: 4_750, needed: 3_280 },
  { code: 4, given: 4_750, needed: 3_430 },
  { code: 5, given: 4_750, needed: 3_280 },
  { code: 6, given: 7_050, needed: 4_960 },
  { code: 7, given: 7_050, needed: 4_960 },
  { code: 8, given: 6_000, needed: 4_300 },
  { code: 9, given: 4_250, needed: 3_280 },
  { code: 10, given: 5_800, needed: 4_960 },
];

const readPasses = Effect.map(readCatalog(), ({ catalog }) => ({
  catalog,
  passes: catalog.events.filter((event): event is StarPass => event.kind === "star_pass"),
}));

/** The dates that a pass had. */
const datesOf = (code: number) => {
  const { passStartAt = 0, passEndAt = 0 } =
    originals.passes.find((pass) => pass.code === code) ?? {};
  return { startsAt: minuteAt(passStartAt), endsAt: minuteAt(passEndAt) };
};

describe.skipIf(!hasGameFiles)("The original star passes", () => {
  it("are 11, with 460 levels and 553 missions", () => {
    assert.strictEqual(originals.passes.length, 11);
    assert.strictEqual(originals.free.length, 460);
    assert.strictEqual(originals.premium.length, 460);
    assert.strictEqual(originals.missions.length, 553);
  });
});

layer(RetailApp)("The star passes of the retail seed", (it) => {
  it.effect.skipIf(!hasGameFiles)("have every level, reward and mission of the originals", () =>
    Effect.gen(function* () {
      const { catalog, passes } = yield* readPasses;
      const { isPossible, hasPrize } = availabilityIn(catalog);
      assert.deepStrictEqual(
        passes.map(({ code }) => code),
        originals.passes.map(({ code }) => code),
      );
      for (const pass of passes) {
        const isTheirs = ({ starPassID }: { starPassID: number }) => starPassID === pass.code;
        const free = originals.free.filter(isTheirs);
        const premium = originals.premium.filter(isTheirs);
        assert.strictEqual(pass.levels.length, free.length);
        for (const [index, level] of pass.levels.entries()) {
          const name = `level ${index + 1} of ${pass.code}`;
          const [left, right] = [free[index], premium[index]];
          if (left === undefined || right === undefined) return assert.fail(name);
          assert.deepInclude(left, { passTier: index + 1, passExperience: level.points }, name);
          assert.strictEqual(
            left.passCumulativeExperience,
            allPoints(pass.levels.slice(0, index)),
            name,
          );
          assert.deepStrictEqual(
            level.free,
            left.freePassItemIcon === null || left.freePassRewardQuantity === null
              ? null
              : prizeOfPass(pass.code, left.freePassItemIcon, left.freePassRewardQuantity),
          );
          assert.strictEqual(right.passTier, index + 1);
          assert.deepStrictEqual(
            level.premium,
            prizeOfPass(pass.code, right.premiumPassItemIcon, right.premiumPassQuantity),
          );
          assert.isTrue((level.free === null || hasPrize(level.free)) && hasPrize(level.premium));
        }

        const rows = originals.missions.filter(isTheirs);
        const missions = passMissions(pass);
        assert.strictEqual(missions.length, rows.length);
        const byCode = new Map(rows.map((row) => [row.code, row]));
        for (const { mission, time } of missions) {
          const row = byCode.get(mission.code);
          const text = mission.text.english;
          assert.deepInclude(
            row,
            {
              value: mission.goal.count,
              rewardQuantity: mission.points,
              weeklyMissionType: time.kind === "week" ? time.week : 0,
            },
            text,
          );
          if (time.kind === "day")
            assert.strictEqual((row?.dailyMissionType ?? 0) % 7, time.weekday);
          assert.isTrue(isPossible(mission), text);
          if (mission.goal.kind === "cards")
            assert.strictEqual(
              mission.goal.includesUpgrades,
              !text.includes("upgrade not included"),
              `${mission.code}: ${text}`,
            );
        }
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)("can all be finished with their missions", () =>
    Effect.gen(function* () {
      const { passes } = yield* readPasses;
      assert.deepStrictEqual(
        passes.map((pass) => ({
          code: pass.code,
          given: pointsInRun(pass, datesOf(pass.code)),
          needed: pointsForAll(pass.levels),
        })),
        POINTS,
      );
      for (const pass of passes) {
        const { startsAt, endsAt } = datesOf(pass.code);
        const days = (momentOf(endsAt) - momentOf(startsAt)) / (24 * 60 * 60 * 1000);
        assert.isAtMost(daysToFinish(pass) ?? Infinity, days, pass.name.english);
        assert.isAtMost(allPoints(pass.levels), MOST_POINTS);
      }
    }),
  );

  it.effect.skipIf(!hasGameFiles)(
    "have the dates of a run in the texts, and nothing outdated",
    () =>
      Effect.gen(function* () {
        const { passes } = yield* readPasses;
        for (const { code, name, help } of passes) {
          for (const text of [help.english, help.korean]) {
            assert.strictEqual(text?.split(PERIOD).length, 2, `${code}: ${text}`);
            assert.notMatch(text ?? "", /KST|까지|<|>|updated before|14 days|Unknown/, `${code}`);
          }
          assert.notInclude(name.english, "Unknown");
        }
      }),
  );

  it.effect.skipIf(!hasGameFiles)("can all be in the game at once, as they were", () =>
    Effect.gen(function* () {
      const { catalog, passes } = yield* readPasses;
      const files = readFile("work/cdn/index.json", Schema.Record(Schema.String, Schema.String));
      const book = makeTextBook(catalogRows("lcd"));
      const runs = passes.map(({ code }, index): EventRun => ({
        id: index + 1,
        kind: "star_pass",
        event: code,
        startsAt: "2026-12-25T00:00",
        endsAt: "2027-01-08T14:00",
      }));
      const edits = eventEdits(
        { content: { ...ORIGINAL_CONTENT, events: runs }, catalog, publishedAt: 0 },
        {
          addressOf: (path) => path,
          texts: book,
          looks: makeRewardLooks([], catalogNames(catalog)),
          passLooks: makePassLooks(catalogRows("fpr"), catalogRows("ppr")),
        },
      );
      const rowsOf = (name: Table) =>
        edits.filter((edit) => edit.table === name).flatMap(({ edit }) => edit([]));
      const passOf = new Map(runs.map((run) => [gameCodeOf(run), run.event]));

      // The missions only use texts that the game has already
      assert.deepStrictEqual(book.added, []);
      for (const name of ["sps", "spi", "fpr", "ppr", "pms"] as const) {
        const rows = rowsOf(name);
        const [example = {}] = catalogRows(name);
        for (const row of rows) {
          assert.sameMembers(Object.keys(row), Object.keys(example), name);
          for (const [column, original] of Object.entries(example))
            if (original !== null && row[column] !== null)
              assert.strictEqual(isText(row[column]), isText(original), `${name} ${column}`);
        }
        const codes = rows.map(({ code }) => code);
        assert.strictEqual(new Set(codes).size, codes.length, name);
        assert.isAtMost(Math.max(...codes), 32_767, name);
      }

      // Each reward still shows what it is, although another pass may have had another picture for it
      const isIcon = Schema.decodeUnknownSync(Int);
      const icons = new Set(readFile("work/catalog/erd.json", Rows.to).map(({ code }) => code));
      const free = rowsOf("fpr");
      for (const [index, original] of originals.free.entries()) {
        const { freePassItemIcon: icon, freePassRewardQuantity: quantity } = original;
        const row = free[index];
        assert.deepInclude(row, {
          passTier: original.passTier,
          passExperience: original.passExperience,
          passCumulativeExperience: original.passCumulativeExperience,
          freePassRewardQuantity: quantity,
        });
        if (icon === null || quantity === null) assert.isNull(row?.freePassItemIcon);
        else {
          const shown = isIcon(row?.freePassItemIcon);
          assert.isTrue(icons.has(shown));
          assert.deepStrictEqual(
            prizeOfPass(original.starPassID, shown, quantity),
            prizeOfPass(original.starPassID, icon, quantity),
          );
        }
      }
      const premium = rowsOf("ppr");
      for (const [index, original] of originals.premium.entries()) {
        const row = premium[index];
        assert.strictEqual(passOf.get(isIcon(row?.starPassID)), original.starPassID);
        assert.deepInclude(row, {
          passTier: original.passTier,
          premiumPassQuantity: original.premiumPassQuantity,
          preview: original.preview,
        });
        assert.deepStrictEqual(
          prizeOfPass(
            original.starPassID,
            isIcon(row?.premiumPassItemIcon),
            original.premiumPassQuantity,
          ),
          prizeOfPass(
            original.starPassID,
            original.premiumPassItemIcon,
            original.premiumPassQuantity,
          ),
        );
      }

      const missions = rowsOf("pms");
      assert.strictEqual(missions.length, originals.missions.length);
      const wordsOf = (code: Schema.Json | undefined) => texts.get(isIcon(code));
      const placeOf = (pass: number, week: number, day: number | null, place: number) =>
        `${pass} ${week} ${day === null ? "" : day % 7} ${place}`;
      const byPlace = new Map(
        missions.map((row) => [
          placeOf(
            passOf.get(isIcon(row.starPassID)) ?? -1,
            isIcon(row.weeklyMissionType),
            row.dailyMissionType === null ? null : isIcon(row.dailyMissionType),
            isIcon(row.orderIndex),
          ),
          row,
        ]),
      );
      for (const original of originals.missions) {
        const row = byPlace.get(
          placeOf(
            original.starPassID,
            original.weeklyMissionType,
            original.dailyMissionType,
            original.orderIndex,
          ),
        );
        assert.deepInclude(row, { value: original.value, rewardQuantity: original.rewardQuantity });
        assert.strictEqual(wordsOf(row?.titleLocale), texts.get(original.titleLocale));
        assert.strictEqual(wordsOf(row?.descLocale), texts.get(original.descLocale));
      }
      assert.isTrue(originals.missions.some(({ starPassID }) => starPassID === SPRING));
      assert.isTrue(missions.every(({ dailyMissionType }) => dailyMissionType !== 7));

      const pathOf = Schema.decodeUnknownSync(Schema.String);
      const pictures = [
        ...rowsOf("emt").map(({ eventImageMain }) => pathOf(eventImageMain)),
        ...premium.flatMap(({ previewImage }) => (previewImage ? [pathOf(previewImage)] : [])),
      ].map(englishPath);
      assert.deepStrictEqual(
        pictures.filter((path) => files[path]?.endsWith("blank.png") !== false),
        [],
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)("send everything that a player did not take, once they end", () =>
    Effect.gen(function* () {
      const { catalog, passes } = yield* readPasses;
      const runs = passes.map(({ code }, index): EventRun => ({
        id: index + 1,
        kind: "star_pass",
        event: code,
        startsAt: "1970-01-01T00:00",
        endsAt: "1970-01-15T14:00",
      }));
      yield* publish({ ...ORIGINAL_CONTENT, events: runs }, { ...catalog, events: passes });
      const player = yield* newPlayer("Collector");
      yield* player.call("StarPass.getPassStatus");
      const { db } = yield* Database;
      yield* db.update(passProgress).set({ points: MOST_POINTS, premiumAt: new Date(0) });
      yield* setPlayer(player.id, { cardSlotsBought: 5_000 });
      const before = yield* getPlayer(player.id);
      const cardsOf = db.$count(cards, eq(cards.playerId, player.id));
      const cardsBefore = yield* cardsOf;

      yield* TestClock.setTime(momentOf("1970-01-15T14:00"));
      const Messages = Schema.Array(Schema.Struct({ subject: Schema.String }));
      const list = resultOf(player.call("PostBox.getMessageList"), Messages);
      const messages = yield* list;
      for (const { name } of passes)
        assert.isAtMost(messages.filter(({ subject }) => subject === name.english).length, 44);
      yield* player.call("PostBox.takeAttachmentAll");

      const prizes = passes.flatMap(({ levels }) =>
        levels.flatMap(({ free, premium }) => (free === null ? [premium] : [free, premium])),
      );
      const total = (currency: string) =>
        prizes.reduce(
          (sum, prize) =>
            prize.kind === "currency" && prize.currency === currency ? sum + prize.quantity : sum,
          0,
        );
      const after = yield* getPlayer(player.id);
      assert.strictEqual(after.diamonds - before.diamonds, total("diamond"));
      assert.strictEqual(after.rhythmPoints - before.rhythmPoints, total("rhythm_point"));
      assert.strictEqual(
        (yield* cardsOf) - cardsBefore,
        prizes.reduce((sum, prize) => {
          if (prize.kind === "pack") return sum + prize.size;
          return prize.kind === "single_cards" || prize.kind === "power_ups"
            ? sum + prize.quantity
            : sum;
        }, 0),
      );
      // The player still has to pick these
      assert.strictEqual(
        (yield* list).length,
        prizes.filter(({ kind }) => kind === "card_choice").length,
      );
    }),
  );

  it.effect.skipIf(!hasGameFiles)(
    "have one that can be played from the first mission to the last reward",
    () =>
      Effect.gen(function* () {
        const { catalog, passes } = yield* readPasses;
        const pass = passes.find(({ code }) => code === CHRISTMAS);
        if (pass === undefined) return assert.fail("there is a pass for Christmas");
        const run = {
          id: 1,
          kind: "star_pass",
          event: CHRISTMAS,
          // Moving the clock of a test over many years takes a minute
          startsAt: "1970-01-01T14:00",
          endsAt: "1970-01-22T14:00",
        } as const;
        yield* TestClock.setTime(momentOf(run.startsAt));
        const content = { ...ORIGINAL_CONTENT, events: [run], lastEventId: 1 };
        yield* publish(content, { ...catalog, events: [pass] });
        const player = yield* newPlayer("Santa");
        const code = gameCodeOf(run);
        const State = Schema.Struct({
          tier: Int,
          experience: Int,
          premium: Schema.Boolean,
          tierRewards: Schema.Array(
            Schema.Struct({ freePassReward: Schema.Boolean, premiumPassReward: Schema.Boolean }),
          ),
        });
        const status = Effect.map(
          resultOf(player.call("StarPass.getPassStatus"), Schema.Array(State)),
          ([state]) => state,
        );
        const missions = new Map(
          passMissions(pass).map(({ mission }, index) => [10_001 + index, mission]),
        );
        const list = resultOf(
          player.call("StarPass.getMissionList"),
          Schema.Array(Schema.Struct({ code: Int, status: Int, progressId: Int })),
        );

        let days = 0;
        let points = 0;
        while (((yield* status)?.tier ?? 0) < pass.levels.length) {
          yield* TestClock.setTime(momentOf(run.startsAt) + days * 24 * 60 * 60 * 1000);
          days++;
          assert.isAtMost(days, 21, dayAt(momentOf(run.startsAt)));
          for (const open of (yield* list).filter((row) => row.status === 0)) {
            const mission = missions.get(open.code);
            if (mission === undefined) return assert.fail(`${open.code} is not in the table`);
            if (mission.goal.kind === "attendance")
              yield* player.call("Attendance.checkAttendance");
            else yield* doMission(player, mission.goal);
          }
          for (const done of yield* list) {
            const mission = missions.get(done.code);
            if (done.status === 2) continue;
            assert.strictEqual(done.status, 1, mission?.text.english);
            const { reward } = yield* resultOf(
              player.call("StarPass.getMissionReward", done.progressId),
              Schema.Struct({ reward: RewardList }),
            );
            points += reward[0]?.quantity ?? 0;
          }
          assert.strictEqual((yield* status)?.experience, Math.min(points, 5_160));
        }
        assert.isAtMost(days, daysToFinish(pass) ?? 0);

        const Taken = Schema.Struct({ reward: RewardList });
        yield* resultOf(player.call("StarPass.getTierReward", 1, false, code), Taken);
        yield* resultOf(player.call("StarPass.getTierRewardAll", code), Taken);
        assert.isTrue((yield* status)?.tierRewards.every(({ freePassReward }) => freePassReward));

        yield* setPlayer(player.id, { diamonds: 1_000 });
        const [offer] = passOffers({ content, catalog: { events: [pass] } });
        yield* resultOf(player.call("Store.buyRecommendItem", offer?.code, 0), RewardList);
        const { reward } = yield* resultOf(player.call("StarPass.getTierRewardAll", code), Taken);
        assert.isAbove(reward.length, 5);
        const last = yield* status;
        assert.deepInclude(last, { tier: 50, premium: true });
        assert.isTrue(
          last?.tierRewards.every((taken) => taken.freePassReward && taken.premiumPassReward),
        );
      }),
    60_000,
  );
});
