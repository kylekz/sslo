import type { Admin } from "@sslo/auth/AdminSessions";
import { findChanges } from "@sslo/content/changes";
import {
  FIRST_DRAFT,
  type GameContent,
  isOverlapping,
  ORIGINAL_CONTENT,
  type ScheduledTheme,
} from "@sslo/content/GameContent";
import { Database } from "@sslo/database/Database";
import { contentDraft, contentRevisions, memberships } from "@sslo/database/schema";
import { desc, eq } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { ActivityLog } from "./activityLog.server";

const HISTORY = 10;

/** The same cards cannot be in two featured packs at once. */
export class AlreadyScheduled extends Schema.TaggedError<AlreadyScheduled>()(
  "AlreadyScheduled",
  {},
) {}

/** Another admin changed the draft since it was shown. */
export class DraftChanged extends Schema.TaggedError<DraftChanged>()("DraftChanged", {}) {}

export class NotInDraft extends Schema.TaggedError<NotInDraft>()("NotInDraft", {}) {}

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const log = yield* ActivityLog;

  const revisions = (limit: number) =>
    db
      .select({
        id: contentRevisions.id,
        content: contentRevisions.content,
        publishedAt: contentRevisions.publishedAt,
        publishedBy: memberships.username,
      })
      .from(contentRevisions)
      .leftJoin(memberships, eq(memberships.id, contentRevisions.publishedBy))
      .orderBy(desc(contentRevisions.id))
      .limit(limit);

  const liveContent = Effect.map(revisions(1), ([newest]) => newest?.content ?? ORIGINAL_CONTENT);

  const read = Effect.fn("ContentEditor.read")(function* () {
    const live = yield* liveContent;
    const [saved] = yield* db.select().from(contentDraft);
    const draft = saved?.content ?? FIRST_DRAFT;
    return {
      live,
      draft,
      version: saved?.version ?? 0,
      changes: findChanges(live, draft),
      /** Tells the page which themes are on, by the server's clock. */
      now: (yield* DateTime.now).epochMilliseconds,
    };
  }, Effect.orDie);

  /** What each of the last publications changed. */
  const history = Effect.fn("ContentEditor.history")(function* () {
    const newest = yield* revisions(HISTORY + 1);
    return newest.slice(0, HISTORY).map(({ id, content, publishedAt, publishedBy }, index) => ({
      id,
      publishedAt: publishedAt.getTime(),
      publishedBy,
      changes: findChanges(newest[index + 1]?.content ?? ORIGINAL_CONTENT, content),
    }));
  }, Effect.orDie);

  /** Reads the draft and keeps other admins from changing it until the transaction ends. */
  const lock = Effect.gen(function* () {
    yield* db
      .insert(contentDraft)
      .values({ content: FIRST_DRAFT, version: 0 })
      .onConflictDoNothing();
    const [draft] = yield* db.select().from(contentDraft).for("update");
    return draft ?? (yield* Effect.die("the draft disappeared"));
  }).pipe(Effect.orDie);

  const save = (content: GameContent, version: number) =>
    db.update(contentDraft).set({ content, version }).pipe(Effect.orDie);

  /** Changes the draft. Two admins who change different things at the same time both keep their change. */
  const edit = Effect.fn("ContentEditor.edit")(
    <E>(admin: Admin, change: (draft: GameContent) => Effect.Effect<GameContent, E>) =>
      transaction(
        Effect.gen(function* () {
          const { content, version } = yield* lock;
          const edited = yield* change(content);
          const changes = findChanges(content, edited);
          if (changes.length === 0) return;
          yield* save(edited, version + 1);
          yield* log.record(admin, { kind: "content_changed", changes });
        }),
      ),
  );

  const schedule = Effect.fnUntraced(function* (draft: GameContent, theme: ScheduledTheme) {
    const others = draft.themes.filter(({ id }) => id !== theme.id);
    const isTaken = others.some(
      (other) => other.release === theme.release && isOverlapping(other, theme),
    );
    if (isTaken) return yield* new AlreadyScheduled();
    return {
      ...draft,
      themes: [...others, theme].toSorted(
        (one, other) => one.startsOn.localeCompare(other.startsOn) || one.id - other.id,
      ),
      lastThemeId: Math.max(draft.lastThemeId, theme.id),
    };
  });

  const addTheme = (admin: Admin, theme: Omit<ScheduledTheme, "id">) =>
    edit(admin, (draft) => schedule(draft, { ...theme, id: draft.lastThemeId + 1 }));

  const moveTheme = (
    admin: Admin,
    id: number,
    dates: Pick<ScheduledTheme, "startsOn" | "endsOn">,
  ) =>
    edit(
      admin,
      Effect.fnUntraced(function* (draft) {
        const theme = draft.themes.find((scheduled) => scheduled.id === id);
        if (theme === undefined) return yield* new NotInDraft();
        return yield* schedule(draft, { ...theme, ...dates });
      }),
    );

  const removeTheme = (admin: Admin, id: number) =>
    edit(admin, (draft) =>
      Effect.succeed({ ...draft, themes: draft.themes.filter((theme) => theme.id !== id) }),
    );

  /** Finishes the draft that was on the screen, unless it has changed since. */
  const finish = <A>(
    version: number,
    use: (draft: GameContent, live: GameContent) => Effect.Effect<A>,
  ) =>
    transaction(
      Effect.gen(function* () {
        const draft = yield* lock;
        if (draft.version !== version) return yield* new DraftChanged();
        return yield* use(draft.content, yield* Effect.orDie(liveContent));
      }),
    );

  const publish = Effect.fn("ContentEditor.publish")((admin: Admin, version: number) =>
    finish(
      version,
      Effect.fnUntraced(function* (content, live) {
        const publishedAt = DateTime.toDateUtc(yield* DateTime.now);
        const [revision] = yield* db
          .insert(contentRevisions)
          .values({ content, publishedBy: admin.id, publishedAt })
          .returning({ id: contentRevisions.id });
        if (revision === undefined) return yield* Effect.die("insert returned nothing");
        const changes = findChanges(live, content);
        yield* log.record(admin, { kind: "published", revision: revision.id, changes });
      }, Effect.orDie),
    ),
  );

  /** Makes the draft the same as what is live. IDs that were given out stay used. */
  const discard = Effect.fn("ContentEditor.discard")((admin: Admin, version: number) =>
    finish(
      version,
      Effect.fnUntraced(function* (draft, live) {
        yield* save({ ...live, lastThemeId: draft.lastThemeId }, version + 1);
        const changes = findChanges(live, draft);
        yield* log.record(admin, { kind: "draft_discarded", changes });
      }),
    ),
  );

  return { read, history, edit, addTheme, moveTheme, removeTheme, publish, discard };
});

/** The draft that all admins work on, and its publication. */
export class ContentEditor extends Context.Service<ContentEditor, Effect.Success<typeof make>>()(
  "@sslo/admin/ContentEditor",
) {
  static readonly layer = Layer.effect(ContentEditor, make);
}
