import { describeItems, prizeNames } from "@/lib/describe";
import { ActivityLog } from "@/lib/server/activityLog.server";
import { Draft } from "@/lib/server/draft.server";
import { type GiftRequest, Gifts } from "@/lib/server/gifts.server";
import { PlayerDirectory } from "@/lib/server/playerDirectory.server";
import { assert, layer } from "@effect/vitest";
import { Database } from "@sslo/database/Database";
import { ledger, mail, plays } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { addAdmin, addPlayer, errorOf, TestPanel } from "./TestPanel.ts";

const gift = (items: Partial<GiftRequest["items"]>): GiftRequest => ({
  id: crypto.randomUUID(),
  items: { diamonds: 0, rhythmPoints: 0, headphones: 0, themeChangers: 0, ...items },
  subject: "It's a gift",
  message: "Merry Christmas!",
  days: 30,
});

const mailOf = Effect.fnUntraced(function* (playerId: number) {
  const { db } = yield* Database;
  return yield* db.select().from(mail).where(eq(mail.playerId, playerId)).orderBy(mail.id);
});

layer(TestPanel)("Gifts", (it) => {
  it.effect("put one message for each kind of thing into the mailbox, once", () =>
    Effect.gen(function* () {
      const gifts = yield* Gifts;
      const admin = yield* addAdmin("Mina");
      const player = yield* addPlayer("moonrise");
      const request = gift({ diamonds: 100, themeChangers: 2 });
      yield* TestClock.adjust("1 day");
      yield* Effect.all(
        Array.from({ length: 4 }, () => gifts.sendToPlayer(admin, player.id, request)),
        { concurrency: "unbounded" },
      );
      const messages = yield* mailOf(player.id);
      assert.deepStrictEqual(
        messages.map((message) => message.gift),
        [
          { kind: "currency", currency: "diamond", quantity: 100 },
          { kind: "theme_changer", quantity: 2 },
        ],
      );
      const [first] = messages;
      assert.strictEqual(first?.subject, "It's a gift");
      const lifetime = (first?.expiresAt.getTime() ?? 0) - (first?.createdAt.getTime() ?? 0);
      assert.strictEqual(lifetime, 30 * 24 * 60 * 60 * 1000);
      assert.strictEqual(yield* errorOf(gifts.sendToPlayer(admin, 999, request)), "NoSuchPlayer");
    }),
  );

  it.effect("hold cards and wallpapers, which wait until the player's game knows them", () =>
    Effect.gen(function* () {
      const gifts = yield* Gifts;
      const { live } = yield* Draft;
      const admin = yield* addAdmin("Hana");
      const player = yield* addPlayer("eclipse");
      const prizes = [
        { kind: "pack", pack: "premium", pool: { kind: "limited" }, size: 10 },
        { kind: "background", code: 1012 },
      ] as const;
      yield* gifts.sendToPlayer(admin, player.id, gift({ diamonds: 5, prizes }));
      const { id: revisionId } = yield* live;
      assert.deepStrictEqual(
        (yield* mailOf(player.id)).map((message) => [message.gift, message.revisionId]),
        [
          [{ kind: "currency", currency: "diamond", quantity: 5 }, null],
          [prizes[0], revisionId],
          [prizes[1], revisionId],
        ],
      );
      const { entries } = yield* (yield* ActivityLog).list({ kind: "gift_sent" });
      const { action } = entries.find(({ playerId }) => playerId === player.id) ?? {};
      const items = action?.kind === "gift_sent" ? action.items : undefined;
      const options = { themes: [], groups: [], artists: [], profileSets: [] };
      const names = prizeNames({ ...options, backgrounds: [{ code: 1012, name: "Be Honest" }] });
      assert.strictEqual(
        items && describeItems(items, names),
        "5 diamonds, a premium pack with 10 cards from limited themes, the wallpaper “Be Honest”",
      );
    }),
  );

  it.effect("reach everyone who has a name, if the admin knew how many that are", () =>
    Effect.gen(function* () {
      const gifts = yield* Gifts;
      const admin = yield* addAdmin("Theo");
      const [one, other] = [yield* addPlayer("One"), yield* addPlayer("Other")];
      const unnamed = yield* addPlayer(null);
      const count = yield* gifts.countPlayers;
      const request = gift({ headphones: 3 });
      assert.strictEqual(
        yield* errorOf(gifts.sendToEveryone(admin, count + 1, request)),
        "PlayerCountChanged",
      );
      assert.strictEqual((yield* mailOf(one.id)).length, 0);

      yield* gifts.sendToEveryone(admin, count, request);
      yield* gifts.sendToEveryone(admin, count, request);
      assert.strictEqual((yield* mailOf(one.id)).length, 1);
      assert.strictEqual((yield* mailOf(other.id)).length, 1);
      assert.strictEqual((yield* mailOf(unnamed.id)).length, 0);

      const log = yield* ActivityLog;
      const { entries } = yield* log.list({ kind: "gift_sent" });
      const [sent] = entries.filter((entry) => entry.admin === "Theo");
      assert.deepInclude(sent?.action, { kind: "gift_sent", players: count });
    }),
  );
});

layer(TestPanel)("Player directory", (it) => {
  it.effect("finds players by a part of their name or by their number", () =>
    Effect.gen(function* () {
      const directory = yield* PlayerDirectory;
      const player = yield* addPlayer("Moon_Rise");
      yield* addPlayer("MoonXRise");
      const names = (text: string) =>
        Effect.map(directory.search(text), (found) =>
          found.players.map(({ nickname }) => `${nickname}`).toSorted((a, b) => (a < b ? -1 : 1)),
        );
      assert.deepStrictEqual(yield* names("oon"), ["MoonXRise", "Moon_Rise"]);
      assert.deepStrictEqual(yield* names("moon_r"), ["Moon_Rise"]);
      assert.include(yield* names(`${player.id}`), "Moon_Rise");
      assert.deepStrictEqual(yield* names("99999999999999"), []);
    }),
  );

  it.effect("explains each balance, page by page", () =>
    Effect.gen(function* () {
      const directory = yield* PlayerDirectory;
      const { db } = yield* Database;
      const player = yield* addPlayer("Historian", { diamonds: 30, rhythmPoints: 500 });
      const [play] = yield* db
        .insert(plays)
        .values({
          playerId: player.id,
          songCode: 1001,
          groupCode: 1001,
          difficulty: 2,
          isRehearsal: false,
          deck: [],
          startedAt: new Date(0),
        })
        .returning({ id: plays.id });
      const change = (currency: "diamond" | "rhythm_point", amount: number, reason: string) => ({
        playerId: player.id,
        currency,
        change: amount,
        reason,
      });
      yield* db
        .insert(ledger)
        .values([
          ...Array.from({ length: 30 }, () => change("diamond", 1, "mission:1")),
          change("diamond", -5, "limited:10002"),
          change("rhythm_point", 500, "attendance:2026-12-24"),
          change("diamond", 5, `song:${play?.id}`),
        ]);

      const first = yield* directory.history(player.id);
      assert.isTrue(first.hasMore);
      const [song, attendance, pack, mission] = first.entries;
      assert.deepInclude(song, { change: 5, left: 30 });
      assert.deepStrictEqual(song?.cause, { kind: "song", name: "Hi High", difficulty: 2 });
      assert.deepInclude(attendance, { currency: "rhythm_point", left: 500 });
      assert.deepStrictEqual(attendance?.cause, {
        kind: "other",
        name: "attendance",
        detail: "2026-12-24",
      });
      assert.strictEqual(pack?.left, 25);
      assert.strictEqual(mission?.left, 30);

      const second = yield* directory.history(player.id, first.entries.at(-1)?.id);
      assert.isFalse(second.hasMore);
      assert.strictEqual(first.entries.length + second.entries.length, 33);
      assert.strictEqual(second.entries.at(-1)?.left, 1);
    }),
  );
});
