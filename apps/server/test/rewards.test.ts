import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Cards } from "../src/cards/Cards.ts";
import { GRADE } from "../src/cards/grades.ts";
import { GameCode } from "../src/game/GameError.ts";
import {
  codeOf,
  getPlayer,
  login,
  newPlayer,
  playSong,
  resultOf,
  RewardList,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

const MissionList = Schema.Array(
  Schema.Struct({
    code: Schema.Int,
    status: Schema.Int,
    progress: Schema.Int,
    progressId: Schema.Int,
  }),
);

const missionsOf = (player: TestPlayer) =>
  Effect.map(
    resultOf(player.call("Mission.getMissionList"), MissionList),
    (list) => new Map(list.map((row) => [row.code, row])),
  );

const Messages = Schema.Array(
  Schema.Struct({ objectID: Schema.Int, provideItem: Schema.Int, quantity: Schema.Int }),
);
const messagesOf = (player: TestPlayer) =>
  resultOf(player.call("PostBox.getMessageList"), Messages);

const fillInventory = Effect.fnUntraced(function* (player: TestPlayer, count: number) {
  yield* (yield* Cards).create(
    player.id,
    Array.from({ length: count }, () => ({ cardCode: 1001, grade: GRADE.C, level: 1 })),
  );
});

const claimMission = (player: TestPlayer, progressId = 0) =>
  player.call("Mission.getMissionReward", progressId);

layer(TestApp)("Missions", (it) => {
  it.effect("counts songs, tells the client, and pays each mission once", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HeeJin");
      const before = yield* missionsOf(player);
      assert.strictEqual(
        yield* codeOf(claimMission(player, before.get(1)?.progressId)),
        GameCode.MissionUnavailable,
      );

      const { invoke } = yield* playSong(player);
      assert.deepStrictEqual(
        invoke.map(({ method }) => method),
        ["updateMissionProgress"],
      );
      const after = yield* missionsOf(player);
      assert.deepInclude(after.get(1), { status: 1, progress: 1 });
      assert.deepInclude(after.get(11), { status: 0, progress: 1 });
      assert.deepInclude(after.get(5), { status: 0, progress: 2 });

      const claims = Array.from({ length: 5 }, () =>
        codeOf(claimMission(player, after.get(1)?.progressId)),
      );
      const codes = yield* Effect.all(claims, { concurrency: "unbounded" });
      assert.strictEqual(codes.filter((code) => code === GameCode.Ok).length, 1);
      assert.strictEqual((yield* getPlayer(player.id)).headphones, 22);
      assert.deepInclude((yield* missionsOf(player)).get(1), { status: 2 });
    }),
  );

  it.effect("completes the daily set, and starts again at two in the morning in Korea", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HyunJin");
      yield* playSong(player);
      yield* player.call("Store.buyCardPack", 5);
      const [target = 0, material = 0] = (yield* (yield* Cards).create(player.id, [
        { cardCode: 1001, grade: GRADE.C, level: 1 },
        { cardCode: 1002, grade: GRADE.C, level: 1 },
      ])).map((card) => card.id);
      yield* player.call("CardInventory.intensify", target, `[${material}]`, 1, 1);
      const done = yield* missionsOf(player);
      assert.deepInclude(done.get(5), { status: 1, progress: 4 });
      assert.deepInclude(done.get(14), { status: 0, progress: 1 });

      // The clock starts at nine in the morning, so this is just before and after two at night
      yield* TestClock.setTime(16.9 * 60 * 60 * 1000);
      assert.strictEqual((yield* missionsOf(player)).get(5)?.progress, 4);
      yield* TestClock.setTime(17.1 * 60 * 60 * 1000);
      const next = yield* missionsOf(player);
      assert.strictEqual(next.get(5)?.progress, 0);
      assert.strictEqual(next.get(14)?.progress, 1);
      assert.strictEqual(
        yield* codeOf(claimMission(player, done.get(5)?.progressId)),
        GameCode.MissionUnavailable,
      );
    }),
  );

  it.effect("does not let players claim each other's missions", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("HaSeul");
      const thief = yield* newPlayer("Thief");
      yield* playSong(player);
      const mission = (yield* missionsOf(player)).get(1);
      assert.strictEqual(
        yield* codeOf(claimMission(thief, mission?.progressId)),
        GameCode.MissionUnavailable,
      );
    }),
  );

  it.effect("does not use up IDs by looking at the list", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      yield* missionsOf(player);
      const { db } = yield* Database;
      const lastId = Effect.map(
        db.execute(sql`select last_value from mission_progress_id_seq`),
        ({ rows }) => rows[0],
      );
      const before = yield* lastId;
      yield* missionsOf(player);
      yield* playSong(player);
      assert.deepStrictEqual(yield* lastId, before);
    }),
  );
});

layer(TestApp)("Attendance", (it) => {
  const HOUR = 60 * 60 * 1000;

  it.effect("pays once a day, and a bonus for three days in a row", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("YeoJin");
      const attend = player.call("Attendance.checkAttendance");
      const first = yield* Effect.all([attend, attend, attend].map(codeOf), {
        concurrency: "unbounded",
      });
      assert.strictEqual(first.filter((code) => code === GameCode.Ok).length, 1);
      assert.strictEqual(first.filter((code) => code === GameCode.AlreadyAttended).length, 2);

      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(
        (yield* resultOf(attend, RewardList)).map(({ tag }) => tag),
        ["attendanceReward"],
      );
      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(
        (yield* resultOf(attend, RewardList)).map(({ tag, quantity }) => ({ tag, quantity })),
        [
          { tag: "attendanceReward", quantity: 10 },
          { tag: "attendanceConsecutiveReward", quantity: 5000 },
        ],
      );
      const Info = Schema.Struct({
        day1: Schema.Boolean,
        day3: Schema.Boolean,
        day4: Schema.Boolean,
        consecutiveCount: Schema.Int,
      });
      assert.deepStrictEqual(yield* resultOf(player.call("Attendance.getAttendanceInfo"), Info), {
        day1: true,
        day3: true,
        day4: false,
        consecutiveCount: 3,
      });
      assert.strictEqual((yield* getPlayer(player.id)).diamonds, 330);
    }),
  );

  it.effect("starts a streak again after a missed day, without paying the same bonus twice", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(0);
      const player = yield* newPlayer("ViVi");
      const attend = resultOf(player.call("Attendance.checkAttendance"), RewardList);
      const tags: Array<number> = [];
      for (const day of [0, 1, 2, 4, 5, 6]) {
        yield* TestClock.setTime(day * 24 * HOUR);
        tags.push((yield* attend).length);
      }
      assert.deepStrictEqual(tags, [1, 1, 2, 1, 1, 1]);
    }),
  );

  it.effect("only pays for play time that can have passed", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(0);
      const player = yield* newPlayer("KimLip");
      const claim = (reward: number) =>
        codeOf(player.call("Attendance.playtimeAttendance", 1, reward));
      assert.strictEqual(yield* claim(1), GameCode.Generic);
      yield* TestClock.adjust("5 minutes");
      assert.strictEqual(yield* claim(1), GameCode.Ok);
      assert.strictEqual(yield* claim(1), GameCode.AlreadyAttended);
      assert.strictEqual(yield* claim(2), GameCode.Generic);
      assert.strictEqual(yield* claim(3), GameCode.Generic);

      // A new login does not reset the time already spent
      const save = (reward: number) => codeOf(player.call("Account.savePlayTime", reward, 2));
      assert.strictEqual(yield* save(1), GameCode.Ok);
      // The second reward needs ten minutes, so this one is not believed
      assert.strictEqual(yield* save(2), GameCode.Ok);
      yield* TestClock.adjust("5 minutes");
      const { result } = yield* login(player.guest);
      const { playTimeTakeable } = yield* Schema.decodeUnknownEffect(
        Schema.Struct({ playTimeTakeable: Schema.Int }),
      )(result);
      assert.strictEqual(playTimeTakeable, 1);
      const again = yield* player.relogin;
      assert.strictEqual(
        yield* codeOf(again.call("Attendance.playtimeAttendance", 1, 2)),
        GameCode.Ok,
      );
    }),
  );

  it.effect("counts play time from midnight for someone who was already playing", () =>
    Effect.gen(function* () {
      // Midnight in Korea is fifteen hours after the clock starts
      yield* TestClock.setTime(14.8 * HOUR);
      const player = yield* newPlayer("HyeJoo");
      yield* TestClock.setTime(15.1 * HOUR);
      const session = yield* player.relogin;
      const claim = (reward: number) =>
        codeOf(session.call("Attendance.playtimeAttendance", 1, reward));
      assert.strictEqual(yield* claim(1), GameCode.Ok);
      assert.strictEqual(yield* claim(2), GameCode.Generic);
      yield* TestClock.adjust("4 minutes");
      assert.strictEqual(yield* claim(2), GameCode.Ok);
    }),
  );
});

layer(TestApp)("Mailbox", (it) => {
  it.effect("keeps reward cards that do not fit until there is room", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("JinSoul");
      yield* player.call("Store.buyCardPack", 5);
      const mission = (yield* missionsOf(player)).get(4);
      yield* fillInventory(player, 184);
      const { code, result, invoke } = yield* claimMission(player, mission?.progressId);
      assert.strictEqual(code, GameCode.Ok);
      assert.deepStrictEqual(result, { reward: [] });
      assert.includeMembers(
        invoke.map(({ method }) => method),
        ["exceedMaxCardInventory", "sendCardPackInPostBox"],
      );

      const [message] = yield* messagesOf(player);
      assert.deepInclude(message, { provideItem: 2, quantity: 1 });
      const take = player.call("PostBox.takeAttachment", message?.objectID, true);
      assert.strictEqual(yield* codeOf(take), GameCode.InventoryFull);
      assert.strictEqual(
        yield* codeOf(player.call("PostBox.takeAttachmentAll")),
        GameCode.InventoryFull,
      );

      yield* player.call("Store.buyInvenExpand");
      const thief = yield* newPlayer("Thief");
      assert.strictEqual(
        yield* codeOf(thief.call("PostBox.takeAttachment", message?.objectID, true)),
        GameCode.MessageGone,
      );
      const takes = yield* Effect.all([take, take, take].map(codeOf), { concurrency: "unbounded" });
      assert.strictEqual(takes.filter((taken) => taken === GameCode.Ok).length, 1);
      assert.deepStrictEqual(yield* messagesOf(player), []);
    }),
  );

  it.effect("loses messages after thirty days", () =>
    Effect.gen(function* () {
      const player = yield* newPlayer("Choerry");
      yield* player.call("Store.buyCardPack", 5);
      yield* fillInventory(player, 184);
      yield* claimMission(player, (yield* missionsOf(player)).get(4)?.progressId);
      const [message] = yield* messagesOf(player);
      yield* TestClock.adjust("29 days");
      assert.strictEqual((yield* messagesOf(player)).length, 1);
      yield* TestClock.adjust("1 day");
      const later = yield* player.relogin;
      assert.deepStrictEqual(yield* messagesOf(later), []);
      yield* later.call("Store.buyInvenExpand");
      assert.strictEqual(
        yield* codeOf(later.call("PostBox.takeAttachment", message?.objectID, true)),
        GameCode.MessageGone,
      );
    }),
  );
});
