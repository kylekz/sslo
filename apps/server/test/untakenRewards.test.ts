import { assert, layer } from "@effect/vitest";
import type { EventRun } from "@sslo/content/events";
import type { PassLevel, StarPass } from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";
import { DUPLICATE_DIAMONDS } from "@sslo/content/storeItems";
import { Database } from "@sslo/database/Database";
import { mail, passProgress, passRewards } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { DateTime, Effect, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";
import { Rewards } from "../src/economy/Rewards.ts";
import { CurrentPlayer } from "../src/game/CurrentPlayer.ts";
import { GameCode } from "../src/game/GameError.ts";
import { UntakenRewards } from "../src/passes/UntakenRewards.ts";
import { Players } from "../src/players/Players.ts";
import { Collectibles } from "../src/profile/Collectibles.ts";
import { PLAY_PASS } from "./originalCatalog.ts";
import {
  buyLevel,
  buyPremium,
  claimAll,
  claimLevel,
  DAY,
  fromTheStart,
  offerOf,
  PASS,
  RUN,
  run,
  setPoints,
  stateOf,
  statesOf,
} from "./playPasses.ts";
import {
  codeOf,
  getPlayer,
  newPlayer,
  resultOf,
  RewardList,
  setPlayer,
  TestApp,
  type TestPlayer,
} from "./TestApp.ts";

/** Two in the afternoon in Korea, which is when most passes end. */
const END = Date.UTC(1970, 0, 15, 5);
const SECOND = 1_000;

const MessageList = Schema.Array(
  Schema.Struct({
    objectID: Schema.Int,
    provideItem: Schema.Int,
    quantity: Schema.Int,
    subject: Schema.String,
    description: Schema.String,
    expiredAt: Schema.Int,
  }),
);
/** Loads the mailbox, as the game does at a login and in the lobby. */
const openMailbox = (player: TestPlayer) =>
  resultOf(player.call("PostBox.getMessageList"), MessageList);
/** The numbers of the rewards and how many there are, the oldest first. */
const mailOf = (player: TestPlayer) =>
  Effect.map(openMailbox(player), (messages) =>
    messages.toReversed().map(({ provideItem, quantity }) => [provideItem, quantity]),
  );

const DIAMONDS = 9;
const POINTS = 10;
const PACK = 0;
const CHOICE = 95;

const takenBy = Effect.fnUntraced(function* ({ id }: TestPlayer) {
  const { db } = yield* Database;
  return yield* db.select().from(passRewards).where(eq(passRewards.playerId, id));
}, Effect.orDie);

const settledAt = Effect.fnUntraced(function* ({ id }: TestPlayer) {
  const { db } = yield* Database;
  const [row] = yield* db.select().from(passProgress).where(eq(passProgress.playerId, id));
  return row?.settledAt ?? null;
}, Effect.orDie);

/** What another server does when a player's game loads the mailbox there. */
const settleElsewhere = <E, R>(player: TestPlayer, server: Layer.Layer<UntakenRewards, E, R>) =>
  Effect.gen(function* () {
    yield* (yield* UntakenRewards).settle(player.id);
  }).pipe(
    Effect.provide(server),
    Effect.provideServiceEffect(
      CurrentPlayer,
      Effect.map(DateTime.nowAsDate, (loggedInAt) => ({ id: player.id, loggedInAt })),
    ),
  );
/** Has a queue of its own for the calls of a player, so only the database keeps them apart. */
const OtherServer = Layer.fresh(
  UntakenRewards.layer.pipe(Layer.provide(Layer.fresh(Players.layer))),
);

const level = (premium: Prize, free: Prize | null = null): PassLevel => ({
  points: 100,
  free,
  premium,
  preview: null,
});
const withLevels = (levels: ReadonlyArray<PassLevel>): StarPass => ({ ...PLAY_PASS, levels });

layer(TestApp)("Rewards that nobody took", (it) => {
  it.effect("go to the mailbox when a pass ends, if the player had reached them", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("HeeJin");
        yield* setPoints(player, 350);
        yield* claimLevel(player, 1);
        yield* TestClock.setTime(END - 1);
        assert.deepStrictEqual(yield* mailOf(player), []);

        yield* TestClock.setTime(END);
        const messages = yield* openMailbox(player);
        // Level 2 has nothing for free, and the points of level 4 are left
        assert.deepStrictEqual(
          messages.map(({ provideItem, quantity }) => [provideItem, quantity]),
          [
            [POINTS, 1_000],
            [PACK, 5],
          ],
        );
        assert.deepInclude(messages[0], {
          subject: "Play Star Pass",
          expiredAt: END + 30 * DAY,
        });
        assert.isNotNull(yield* settledAt(player));
        assert.strictEqual(yield* codeOf(claimAll(player)), GameCode.NoStarPass);

        const { rhythmPoints } = yield* getPlayer(player.id);
        const taken = yield* resultOf(player.call("PostBox.takeAttachmentAll"), RewardList);
        assert.deepStrictEqual(
          taken.map(({ item, quantity }) => [item, quantity]),
          [
            [POINTS, 1_000],
            [PACK, 5],
          ],
        );
        assert.strictEqual((yield* getPlayer(player.id)).rhythmPoints, rhythmPoints + 1_000);
        assert.deepStrictEqual(yield* mailOf(player), []);
      }),
    ),
  );

  it.effect("include premium ones only for buyers, with bought levels and the ones up to 10", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const premium = yield* newPlayer("HyunJin");
        yield* setPlayer(premium.id, { diamonds: 5_000 });
        yield* buyPremium(premium);
        const levels = yield* newPlayer("HaSeul");
        yield* setPlayer(levels.id, { diamonds: 5_000 });
        yield* setPoints(levels, 0);
        yield* buyLevel(levels, 12);
        const both = yield* newPlayer("YeoJin");
        yield* setPlayer(both.id, { diamonds: 5_000 });
        yield* buyPremium(both);
        yield* buyLevel(both, 12);

        yield* TestClock.setTime(END);
        // Nine free levels up to 10, one of them with a pack, and ten times 20 diamonds
        assert.deepStrictEqual(yield* mailOf(premium), [
          [POINTS, 8_000],
          [DIAMONDS, 200],
          [PACK, 5],
        ]);
        assert.deepStrictEqual(yield* mailOf(levels), [
          [POINTS, 10_000],
          [PACK, 5],
        ]);
        assert.deepStrictEqual(yield* mailOf(both), [
          [POINTS, 10_000],
          [DIAMONDS, 220],
          [PACK, 5],
          [CHOICE, 1],
        ]);
        const [choice] = yield* openMailbox(both);
        // The game reads both from its own texts
        assert.match(`${choice?.subject} ${choice?.description}`, /^Locale@\d+ Locale@\d+$/);
      }),
    ),
  );

  it.effect("are either claimed or sent at every moment around the end, and never both", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const offsets = [-6, -5, -1, -0.001, 0, 0.001, 1, 5, 6].map((offset) => offset * SECOND);
        const players = yield* Effect.forEach(offsets, (_, index) => newPlayer(`Edge${index}`));
        for (const player of players) yield* setPoints(player, 0);
        for (const [index, offset] of offsets.entries()) {
          const player = players[index];
          if (player === undefined) return assert.fail("there is a player for each moment");
          yield* TestClock.setTime(END + offset);
          const [code, sent] = yield* Effect.all([codeOf(claimLevel(player, 1)), mailOf(player)], {
            concurrency: "unbounded",
          });
          const isClaimed = offset < 0;
          assert.strictEqual(code, isClaimed ? GameCode.Ok : GameCode.NoStarPass, `${offset}`);
          assert.deepStrictEqual(sent, isClaimed ? [] : [[POINTS, 1_000]], `${offset}`);
          assert.strictEqual((yield* takenBy(player)).length, 1);
        }
        // What was claimed in the last second is not sent as well
        for (const player of players.slice(0, 4)) assert.deepStrictEqual(yield* mailOf(player), []);
      }),
    ),
  );

  it.effect("arrive once, however often and wherever the game asks", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("ViVi");
        yield* setPoints(player, 1_100);
        yield* TestClock.setTime(END);
        yield* Effect.all(
          [
            openMailbox(player),
            openMailbox(player),
            settleElsewhere(player, OtherServer),
            settleElsewhere(player, OtherServer),
          ],
          { concurrency: "unbounded" },
        );
        yield* TestClock.adjust("2 hours");
        const sent = [
          [POINTS, 10_000],
          [PACK, 5],
        ];
        assert.deepStrictEqual(yield* mailOf(player), sent);
        assert.strictEqual((yield* takenBy(player)).length, 11);

        // Also if somebody looks again, such as after an update of the server
        const { db } = yield* Database;
        yield* db.update(passProgress).set({ settledAt: null });
        assert.deepStrictEqual(yield* mailOf(player), sent);
        yield* player.call("PostBox.takeAttachmentAll");
        yield* db.update(passProgress).set({ settledAt: null });
        assert.deepStrictEqual(yield* mailOf(player), []);
      }),
    ),
  );

  it.effect("are all still there if a server stops in the middle", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("KimLip");
        yield* setPoints(player, 100);
        yield* TestClock.setTime(END);
        // It stops after it has marked the rewards, and before the mail is there
        const BrokenRewards = Layer.effect(
          Rewards,
          Effect.map(Rewards, (rewards) => ({ ...rewards, leave: () => Effect.die("stopped") })),
        );
        const Broken = Layer.fresh(UntakenRewards.layer.pipe(Layer.provide(BrokenRewards)));
        yield* settleElsewhere(player, Broken);
        assert.deepStrictEqual(yield* takenBy(player), []);
        assert.isNull(yield* settledAt(player));
        assert.deepStrictEqual(yield* mailOf(player), [[POINTS, 1_000]]);
      }),
    ),
  );

  it.effect(
    "wait for players who come back much later, and then stay for as long as other mail",
    () =>
      fromTheStart(
        Effect.gen(function* () {
          yield* run();
          const player = yield* newPlayer("JinSoul");
          yield* setPoints(player, 0);
          // The server was off when the pass ended, and the player was away for half a year
          const back = END + 180 * DAY;
          yield* TestClock.setTime(back);
          const { db } = yield* Database;
          assert.strictEqual(yield* db.$count(mail, eq(mail.playerId, player.id)), 0);
          const [message] = yield* openMailbox(yield* player.relogin);
          assert.deepInclude(message, { quantity: 1_000, expiredAt: back + 30 * DAY });
        }),
      ),
  );

  it.effect("come when staff end a pass early or take it off the schedule", () =>
    fromTheStart(
      Effect.gen(function* () {
        for (const [index, change] of [
          run([{ ...RUN, endsAt: "1970-01-02T00:00" }]),
          run([]),
        ].entries()) {
          yield* TestClock.setTime(index * 10 * DAY);
          yield* run();
          const player = yield* newPlayer(`Early${index}`);
          yield* setPoints(player, 0);
          yield* TestClock.adjust("1 day");
          yield* change;
          // The game still shows it, but nobody can claim anything
          assert.strictEqual(yield* codeOf(claimLevel(player, 1)), GameCode.NoStarPass);
          assert.deepStrictEqual(yield* mailOf(player), [[POINTS, 1_000]]);
          const { tierRewards } = yield* stateOf(player);
          assert.isTrue(tierRewards[0]?.freePassReward);
        }
      }),
    ),
  );

  it.effect("are the ones of the last publication in which the pass was on", () =>
    fromTheStart(
      Effect.gen(function* () {
        const diamonds = (quantity: number) =>
          withLevels(
            PLAY_PASS.levels.map((old) => ({
              ...old,
              free: { kind: "currency", currency: "diamond", quantity },
            })),
          );
        yield* run([RUN], [diamonds(1)]);
        const player = yield* newPlayer("Choerry");
        yield* setPoints(player, 0);
        const away = yield* newPlayer("Yves");
        yield* setPoints(away, 0);
        yield* TestClock.adjust("1 day");
        yield* run([RUN], [diamonds(2)]);
        const again = yield* player.relogin;
        // One that has nothing to do with the levels makes no difference
        yield* TestClock.adjust("1 day");
        yield* run([RUN], [{ ...diamonds(2), premiumPrice: 900 }]);

        // Staff change it for another run after the end, and then drop the old one
        yield* TestClock.setTime(END + DAY);
        const next: EventRun = {
          ...RUN,
          id: 2,
          startsAt: "1970-02-01T00:00",
          endsAt: "1970-02-10T00:00",
        };
        yield* run([RUN, next], [diamonds(3)]);
        yield* TestClock.adjust("1 day");
        yield* run([next], [diamonds(4)]);
        assert.deepStrictEqual(yield* mailOf(again), [[DIAMONDS, 2]]);

        // A game from before the change cannot know what is inside, so it gets nothing yet
        assert.deepStrictEqual(yield* mailOf(away), []);
        assert.isNull(yield* settledAt(away));
        assert.deepStrictEqual(yield* mailOf(yield* away.relogin), [[DIAMONDS, 2]]);
      }),
    ),
  );

  it.effect("count as taken if staff make the pass longer after its end", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Chuu");
        yield* setPoints(player, 200);
        const late = yield* newPlayer("GoWon");
        yield* setPoints(late, 0);
        yield* TestClock.setTime(END + DAY);
        assert.deepStrictEqual(yield* mailOf(player), [
          [POINTS, 1_000],
          [PACK, 5],
        ]);

        const longer: EventRun = { ...RUN, endsAt: "1970-01-25T14:00" };
        yield* run([longer]);
        const again = yield* player.relogin;
        assert.deepStrictEqual(yield* mailOf(yield* late.relogin), []);
        const { tier, tierRewards } = yield* stateOf(again);
        assert.strictEqual(tier, 3);
        assert.deepStrictEqual(
          tierRewards.filter(({ freePassReward }) => freePassReward).map((row) => row.tier),
          [1, 2, 3],
        );
        assert.strictEqual(yield* codeOf(claimAll(again)), GameCode.PassRewardTaken);

        // Only what is new comes at the new end
        yield* setPoints(again, 400);
        yield* TestClock.setTime(END + 10 * DAY);
        assert.deepStrictEqual(yield* mailOf(again), [
          [POINTS, 1_000],
          [PACK, 5],
          [POINTS, 2_000],
        ]);
      }),
    ),
  );

  it.effect("stay in a pass that staff move to a later time", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const player = yield* newPlayer("Hyeju");
        yield* setPoints(player, 0);
        yield* TestClock.adjust("1 day");
        yield* run([{ ...RUN, startsAt: "1970-01-10T00:00" }]);
        const again = yield* player.relogin;
        assert.strictEqual(
          yield* codeOf(again.call("StarPass.getPassStatus")),
          GameCode.NoStarPass,
        );
        assert.deepStrictEqual(yield* mailOf(again), []);
        yield* TestClock.setTime(Date.UTC(1970, 0, 10));
        assert.strictEqual((yield* statesOf(again)).length, 1);
        assert.strictEqual(yield* codeOf(claimLevel(again, 1)), GameCode.Ok);
      }),
    ),
  );

  it.effect("can be anything that a pass gives, put together where it is the same", () =>
    fromTheStart(
      Effect.gen(function* () {
        const card = (grade: 0 | 1, quantity: number): Prize => ({
          kind: "single_cards",
          pool: { kind: "regular" },
          grade,
          isPrism: false,
          quantity,
        });
        const pass = withLevels([
          level(
            { kind: "currency", currency: "diamond", quantity: 5 },
            { kind: "currency", currency: "headphone", quantity: 3 },
          ),
          level(card(0, 8), card(0, 7)),
          level(card(1, 1), { kind: "power_ups", percent: 100, quantity: 1 }),
          level(
            { kind: "background", code: 1012 },
            { kind: "power_ups", percent: 100, quantity: 2 },
          ),
          level({ kind: "profile_set", code: 25_005 }, { kind: "theme_changer", quantity: 1 }),
          // From a limited theme that is not on the schedule any more when the pass ends
          level({
            kind: "single_cards",
            pool: { kind: "theme", theme: 7002, artist: null },
            grade: 4,
            isPrism: true,
            quantity: 1,
          }),
          level({ kind: "pack", pack: "premium", pool: { kind: "limited" }, size: 5 }),
          level({ kind: "currency", currency: "diamond", quantity: 6 }),
        ]);
        yield* run([RUN], [pass]);
        const player = yield* newPlayer("Olivia");
        yield* setPlayer(player.id, { diamonds: 1_000 });
        yield* buyPremium(player, offerOf(RUN, pass));
        // Somebody who has the wallpaper and one of the two pictures already
        const { db } = yield* Database;
        const collectibles = yield* Collectibles;
        yield* collectibles.add(player.id, "background", [1012]);
        yield* collectibles.add(player.id, "profile_picture", [1012]);
        yield* TestClock.setTime(END);
        assert.strictEqual((yield* openMailbox(player)).length, 11);
        const gifts = yield* db
          .select({ gift: mail.gift, subject: mail.subject })
          .from(mail)
          .where(eq(mail.playerId, player.id))
          .orderBy(asc(mail.id));
        assert.deepStrictEqual(
          gifts.map(({ gift }) => [gift.kind, "quantity" in gift ? gift.quantity : 1]),
          [
            ["currency", 3],
            ["currency", 11],
            // A message never has more cards than there is likely room for
            ["single_cards", 10],
            ["single_cards", 5],
            ["power_ups", 3],
            ["single_cards", 1],
            ["background", 1],
            ["theme_changer", 1],
            ["profile_set", 1],
            ["single_cards", 1],
            ["pack", 1],
          ],
        );

        // The game cannot name pictures in its list, so the subject does
        assert.deepStrictEqual(
          gifts.flatMap(({ gift, subject }) =>
            subject === "Play Star Pass" ? [] : [[gift.kind, subject]],
          ),
          [["profile_set", "Profile pictures from Play Star Pass"]],
        );

        const { diamonds } = yield* getPlayer(player.id);
        yield* resultOf(player.call("PostBox.takeAttachmentAll"), RewardList);
        assert.strictEqual(
          (yield* getPlayer(player.id)).diamonds,
          diamonds + 11 + DUPLICATE_DIAMONDS.background + DUPLICATE_DIAMONDS.profilePicture,
        );
        assert.deepStrictEqual(yield* mailOf(player), []);
      }),
    ),
  );

  it.effect("do not bother players who left nothing", () =>
    fromTheStart(
      Effect.gen(function* () {
        yield* run();
        const without = yield* newPlayer("Loona");
        const complete = yield* newPlayer("Artms");
        yield* setPoints(complete, 0);
        yield* claimAll(complete);
        yield* TestClock.setTime(END);
        assert.deepStrictEqual(yield* mailOf(without), []);
        assert.deepStrictEqual(yield* mailOf(complete), []);
        assert.isNull(yield* settledAt(without));
        // Nobody looks at it again
        assert.isNotNull(yield* settledAt(complete));
        assert.strictEqual(
          yield* codeOf(claimLevel(complete, 1, false, PASS)),
          GameCode.NoStarPass,
        );
      }),
    ),
  );
});
