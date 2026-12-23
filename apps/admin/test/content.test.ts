import { ActivityLog } from "@/lib/server/activityLog.server";
import { ContentEditor } from "@/lib/server/contentEditor.server";
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { addAdmin, addOriginalTheme, errorOf, TestPanel } from "./TestPanel.ts";

const SATELLITE = 2002;
const week = { startsOn: "2026-12-28", endsOn: "2027-01-04" };
const nextWeek = { startsOn: "2027-01-04", endsOn: "2027-01-11" };

layer(TestPanel)("Content editor", (it) => {
  it.effect("keeps changes in the draft until they are published", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const mina = yield* addAdmin("Mina");
      yield* Effect.forEach([SATELLITE, 1002, 3003, 4002], addOriginalTheme);
      yield* editor.addTheme(mina, { release: SATELLITE, ...week });
      const draft = yield* editor.read();
      assert.deepStrictEqual(draft.live.themes, []);
      assert.deepStrictEqual(
        draft.changes.map(({ kind }) => kind),
        // The first draft also suggests song rewards
        ["theme_added", "song_rewards"],
      );

      yield* editor.publish(mina, draft.version);
      const published = yield* editor.read();
      assert.deepStrictEqual(published.live, draft.draft);
      assert.deepStrictEqual(published.changes, []);
      const [publication] = yield* editor.history();
      assert.strictEqual(publication?.publishedBy, "Mina");
      assert.strictEqual(publication?.changes.length, 2);
    }),
  );

  it.effect("refuses the same theme twice on one day, and never uses an ID again", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const theo = yield* addAdmin("Theo");
      const again = { release: SATELLITE, startsOn: "2027-01-03", endsOn: "2027-01-10" };
      assert.strictEqual(yield* errorOf(editor.addTheme(theo, again)), "AlreadyScheduled");
      yield* editor.addTheme(theo, { release: SATELLITE, ...nextWeek });
      assert.strictEqual(yield* errorOf(editor.moveTheme(theo, 2, week)), "AlreadyScheduled");
      assert.strictEqual(yield* errorOf(editor.moveTheme(theo, 99, week)), "NotInDraft");

      yield* editor.removeTheme(theo, 2);
      const { version } = yield* editor.read();
      yield* editor.discard(theo, version);
      yield* editor.addTheme(theo, { release: SATELLITE, ...nextWeek });
      const { draft } = yield* editor.read();
      assert.deepStrictEqual(
        draft.themes.map(({ id }) => id),
        [1, 3],
      );
    }),
  );

  it.effect("keeps both changes when two admins save at the same time", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const [one, other] = [yield* addAdmin("One"), yield* addAdmin("Other")];
      yield* Effect.all(
        [
          editor.addTheme(one, { release: 1002, ...week }),
          editor.addTheme(other, { release: 3003, ...week }),
          editor.edit(one, (draft) =>
            Effect.succeed({
              ...draft,
              songRewards: { diamonds: 7, songsPerDay: 10, threeStarBonus: 10 },
            }),
          ),
        ],
        { concurrency: "unbounded" },
      );
      const { draft } = yield* editor.read();
      assert.strictEqual(draft.songRewards.diamonds, 7);
      const releases = new Set(draft.themes.map(({ release }) => release));
      assert.isTrue(releases.has(1002) && releases.has(3003));
    }),
  );

  it.effect("does not publish what the admin has not seen", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Late");
      const { version } = yield* editor.read();
      yield* editor.removeTheme(admin, 1);
      assert.strictEqual(yield* errorOf(editor.publish(admin, version)), "DraftChanged");
      assert.strictEqual(yield* errorOf(editor.discard(admin, version)), "DraftChanged");
    }),
  );

  it.effect("writes down who did what", () =>
    Effect.gen(function* () {
      const editor = yield* ContentEditor;
      const admin = yield* addAdmin("Writer");
      yield* TestClock.adjust("1 hour");
      yield* editor.addTheme(admin, { release: 4002, ...week });
      // Saving the same again is not a change
      const { draft } = yield* editor.read();
      yield* editor.edit(admin, () => Effect.succeed(draft));
      const { entries } = yield* (yield* ActivityLog).list({});
      const own = entries.filter((entry) => entry.admin === "Writer");
      assert.strictEqual(own.length, 1);
      assert.strictEqual(own[0]?.action.kind, "content_changed");
    }),
  );
});
