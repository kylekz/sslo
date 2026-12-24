import { assert, layer } from "@effect/vitest";
import type { EventRun, GameEvent } from "@sslo/content/events";
import { type GameContent, ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import type { NewsBanner } from "@sslo/content/news";
import { Database } from "@sslo/database/Database";
import { contentRevisions } from "@sslo/database/schema";
import { gt } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import {
  CANDLES,
  GODDESS,
  ORIGINAL_CATALOG,
  PLAY_CALENDAR,
  PLAY_MISSIONS,
  PLAY_PASS,
  publish,
} from "./originalCatalog.ts";
import { newPlayer, resultOf, TestApp, type TestPlayer } from "./TestApp.ts";

const HOUR = 60 * 60 * 1000;
/** Nine in the morning in Korea on the first of January 1970, when the clock of a test starts. */
const TODAY = { startsAt: "1970-01-01T09:00", endsAt: "1970-01-01T21:00" };

const banner = (code: number, changed: Partial<NewsBanner> = {}): NewsBanner => ({
  code,
  name: `Banner ${code}`,
  picture: `/banner_${code}.png`,
  eventPicture: null,
  language: "others",
  link: { kind: "none" },
  times: { kind: "dates", ...TODAY },
  ...changed,
});

const show = (
  news: ReadonlyArray<NewsBanner>,
  {
    events = [],
    content = {},
  }: { events?: ReadonlyArray<GameEvent>; content?: Partial<GameContent> } = {},
) =>
  publish(
    { ...ORIGINAL_CONTENT, ...content },
    { ...ORIGINAL_CATALOG, songs: [...ORIGINAL_CATALOG.songs, GODDESS], events, news },
  );

const Row = Schema.Struct({
  objectID: Schema.Int,
  targetLanguage: Schema.Int,
  image: Schema.String,
  uri: Schema.String,
  orderIndex: Schema.Int,
  externalUrl: Schema.Int,
  textColor: Schema.String,
  bannerLocate: Schema.Int,
  bannerPosition: Schema.Int,
  startAt: Schema.Int,
  endAt: Schema.Int,
});
const rowsOf = (player: TestPlayer) =>
  resultOf(player.call("Promotion.getNewsData", 0), Schema.Array(Row));
/** Only those of the box in the lobby. */
const lobbyOf = (player: TestPlayer) =>
  Effect.map(rowsOf(player), (rows) => rows.filter(({ bannerLocate }) => bannerLocate === 1));

const fromTheStart = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { db } = yield* Database;
    yield* TestClock.setTime(0);
    yield* db.delete(contentRevisions).where(gt(contentRevisions.id, 1));
    return yield* test;
  });

layer(TestApp)("News", (it) => {
  it.effect("are in the lobby and behind its button, for each language", () =>
    fromTheStart(
      Effect.gen(function* () {
        const player = yield* newPlayer("HeeJin");
        assert.deepStrictEqual(yield* rowsOf(player), []);
        yield* show([
          banner(7, { language: "all" }),
          banner(3, { language: "korean" }),
          banner(4, { link: { kind: "web", address: "https://example.com/a?b=1" } }),
        ]);
        const rows = yield* rowsOf(player);
        const summary = rows.map((row) => [
          Math.floor(row.objectID / 10),
          row.targetLanguage,
          row.bannerLocate,
          row.orderIndex,
          row.externalUrl,
        ]);
        assert.deepStrictEqual(summary, [
          [7, 0, 1, 0, 0],
          [7, 0, 0, 3, 0],
          [7, 1, 1, 0, 0],
          [7, 1, 0, 3, 0],
          [3, 0, 1, 1, 0],
          [3, 0, 0, 4, 0],
          [4, 1, 1, 2, 1],
          [4, 1, 0, 5, 1],
        ]);
        // The game keeps the pictures under these numbers
        assert.strictEqual(new Set(rows.map(({ objectID }) => objectID)).size, rows.length);
        assert.match(rows[0]?.image ?? "", /^http:\/\/game\.test\/cdn\/banner_7\.png\?v=\d+$/);
        assert.strictEqual(rows.at(-1)?.uri, "https://example.com/a?b=1");
        assert.isTrue(
          rows.every(({ textColor, bannerPosition }) => textColor === "" && bannerPosition === 0),
        );
      }),
    ),
  );

  it.effect("about events have a higher picture in the upper half of the window", () =>
    fromTheStart(
      Effect.gen(function* () {
        const run: EventRun = { id: 1, kind: "calendar", event: PLAY_CALENDAR.code, ...TODAY };
        const link = { kind: "event", run: 1 } as const;
        yield* show([banner(1, { link, eventPicture: "/high.png" }), banner(2, { link })], {
          events: [PLAY_CALENDAR],
          content: { events: [run] },
        });
        const rows = yield* rowsOf(yield* newPlayer("ViVi"));
        assert.deepStrictEqual(
          rows.map(({ bannerLocate, bannerPosition, image }) => [
            bannerLocate,
            bannerPosition,
            new URL(image).pathname,
          ]),
          [
            [1, 0, "/cdn/banner_1.png"],
            [0, 1, "/cdn/high.png"],
            // One from before there were such pictures
            [1, 0, "/cdn/banner_2.png"],
            [0, 0, "/cdn/banner_2.png"],
          ],
        );

        // The game opens the wrong banner if one of the lower half is between two of the upper one
        yield* show(
          [
            banner(1, { link, eventPicture: "/high.png" }),
            banner(2),
            banner(3, { link, eventPicture: "/high.png" }),
          ],
          { events: [PLAY_CALENDAR], content: { events: [run] } },
        );
        const ordered = (yield* rowsOf(yield* newPlayer("Choerry"))).toSorted(
          (one, other) => one.orderIndex - other.orderIndex,
        );
        const codesIn = (locate: number) =>
          ordered
            .filter(({ bannerLocate }) => bannerLocate === locate)
            .map(({ objectID }) => Math.floor(objectID / 10));
        assert.deepStrictEqual(codesIn(0), [1, 3, 2]);
        assert.deepStrictEqual(codesIn(1), [1, 2, 3]);
      }),
    ),
  );

  it.effect("are there on their dates", () =>
    fromTheStart(
      Effect.gen(function* () {
        const later = { startsAt: TODAY.endsAt, endsAt: "1970-01-02T09:00" };
        yield* show([banner(1), banner(2, { times: { kind: "dates", ...later } })]);
        const player = yield* newPlayer("HyunJin");
        const codes = Effect.map(lobbyOf(player), (rows) =>
          rows.map(({ objectID, startAt, endAt }) => [Math.floor(objectID / 10), startAt, endAt]),
        );
        assert.deepStrictEqual(yield* codes, [[1, 0, 12 * HOUR]]);
        yield* TestClock.setTime(12 * HOUR - 1);
        assert.deepStrictEqual(yield* codes, [[1, 0, 12 * HOUR]]);
        yield* TestClock.setTime(12 * HOUR);
        assert.deepStrictEqual(yield* codes, [[2, 12 * HOUR, 24 * HOUR]]);
        yield* TestClock.setTime(24 * HOUR);
        assert.deepStrictEqual(yield* codes, []);
      }),
    ),
  );

  it.effect("lead to events, songs and the shop", () =>
    fromTheStart(
      Effect.gen(function* () {
        const events = [PLAY_CALENDAR, PLAY_MISSIONS, CANDLES, PLAY_PASS];
        const runs = events.map(({ kind, code }, index): EventRun => ({
          id: index + 1,
          kind,
          event: code,
          ...TODAY,
        }));
        yield* show(
          [
            ...runs.map(({ id }) =>
              banner(id, { link: { kind: "event", run: id }, times: { kind: "event" } }),
            ),
            banner(5, { link: { kind: "songs", songs: { kind: "any" } } }),
            banner(6, { link: { kind: "songs", songs: { kind: "group", group: 1001 } } }),
            banner(7, { link: { kind: "songs", songs: { kind: "song", song: GODDESS.code } } }),
            banner(8, { link: { kind: "shop", tab: "card_packs" } }),
            // Neither limited packs nor offers are on sale
            banner(9, { link: { kind: "shop", tab: "limited_packs" } }),
            banner(10, { link: { kind: "shop", tab: "offers" } }),
            banner(11, { link: { kind: "shop", tab: "artist_packs" } }),
            banner(12),
          ],
          { events, content: { events: runs } },
        );
        const player = yield* newPlayer("HaSeul");
        assert.deepStrictEqual(
          (yield* lobbyOf(player)).map(({ uri }) => uri),
          [
            "ss://attendance?code=10001",
            "ss://event?eventType=2&eventCode=10002",
            "ss://event?eventType=1&eventCode=10003",
            "ss://starpass?eventCode=10004&type=reward",
            "ss://selectmusic",
            "ss://selectmusic?group=1001",
            `ss://selectmusic?music=${GODDESS.code}`,
            "ss://store?menu=2000",
            "ss://store?menu=2000",
            "ss://store?menu=2000",
            "ss://store?menu=8000",
            "ss://none",
          ],
        );
      }),
    ),
  );

  it.effect("only lead to what the player's game has, while it is on", () =>
    fromTheStart(
      Effect.gen(function* () {
        const before = yield* newPlayer("YeoJin");
        yield* TestClock.adjust("1 minute");
        const run: EventRun = {
          id: 1,
          kind: "calendar",
          event: PLAY_CALENDAR.code,
          startsAt: "1970-01-01T12:00",
          endsAt: "1970-01-01T15:00",
        };
        yield* show([banner(1, { link: { kind: "event", run: 1 } }), banner(2)], {
          events: [PLAY_CALENDAR],
          content: { events: [run] },
        });
        const urisOf = (player: TestPlayer) =>
          Effect.map(lobbyOf(player), (rows) => rows.map(({ uri }) => uri));
        assert.deepStrictEqual(yield* urisOf(before), ["ss://none"]);

        yield* TestClock.adjust("1 minute");
        const player = { ...before, ...(yield* before.relogin) };
        // It announces the event before that starts
        assert.deepStrictEqual(yield* urisOf(player), ["ss://none", "ss://none"]);
        yield* TestClock.setTime(3 * HOUR);
        assert.deepStrictEqual(yield* urisOf(player), ["ss://attendance?code=10001", "ss://none"]);
        yield* TestClock.setTime(6 * HOUR);
        assert.deepStrictEqual(yield* urisOf(player), ["ss://none", "ss://none"]);
      }),
    ),
  );
});
