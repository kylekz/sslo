import type { Admin } from "@sslo/auth/AdminSessions";
import { availabilityIn } from "@sslo/content/availability";
import { findCatalogChanges } from "@sslo/content/catalogChanges";
import { findChanges } from "@sslo/content/changes";
import { type EventRun, isClashing, isRunOf } from "@sslo/content/events";
import { type GameContent, isOverlapping, type ScheduledTheme } from "@sslo/content/GameContent";
import type { Newcomer, ReplacedCard } from "@sslo/content/nextCatalog";
import { Database } from "@sslo/database/Database";
import {
  cardBook,
  cardDesigns,
  cards,
  contentDraft,
  contentRevisions,
  players,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import type { Gift } from "@sslo/database/types";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { type NewsDesign, NewsLibrary } from "./newsLibrary.server";
import { type Reason, Refused } from "./refused.server";

const HISTORY = 10;

/** The client's number for a reward of single cards. */
const SINGLE_CARDS = 2;

/** Long enough for players who take a break. */
const WELCOME_CARDS_KEPT_FOR = { days: 365 };

/** Why two runs cannot be on together. */
const CLASHES = {
  collecting: "event_clashes",
  missions: "event_is_on",
  star_pass: "event_is_on",
  calendar: "calendar_clashes",
} satisfies Record<EventRun["kind"], Reason>;

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const log = yield* ActivityLog;

  const draft = yield* Draft;
  const news = yield* NewsLibrary;

  const read = Effect.fn("ContentEditor.read")(function* () {
    const live = yield* draft.live;
    const { content, version } = yield* draft.current;
    const { next } = yield* draft.catalogs;
    const changes = findChanges(live.content, content);
    return {
      live: live.content,
      draft: content,
      version,
      changes: [...changes, ...findCatalogChanges(live.catalog, next.catalog)],
      /** Whether there is something to discard. Themes and groups are changed back one by one. */
      canDiscard: changes.length > 0,
      waiting: next.waiting,
      newcomers: next.newcomers,
      /** Tells the page which themes are on, by the server's clock. */
      now: (yield* DateTime.now).epochMilliseconds,
    };
  });

  /** What each of the last publications changed. */
  const history = Effect.fn("ContentEditor.history")(function* () {
    const { entries } = yield* log.list({ kind: "published", limit: HISTORY });
    return entries.flatMap(({ id, action, admin, createdAt }) =>
      action.kind === "published"
        ? [{ id, publishedAt: createdAt, publishedBy: admin, changes: action.changes }]
        : [],
    );
  });

  const save = (content: GameContent, version: number) =>
    db.update(contentDraft).set({ content, version }).pipe(Effect.orDie);

  /** Changes the draft. Two admins who change different things at the same time both keep their change. */
  const edit = Effect.fn("ContentEditor.edit")(
    <E>(admin: Admin, change: (content: GameContent) => Effect.Effect<GameContent, E>) =>
      transaction(
        Effect.gen(function* () {
          const { content, version } = yield* draft.lock;
          const edited = yield* change(content);
          const changes = findChanges(content, edited);
          if (changes.length === 0) return;
          yield* save(edited, version + 1);
          yield* log.record(admin, { kind: "content_changed", changes });
        }),
      ),
  );

  const schedule = Effect.fnUntraced(function* (content: GameContent, theme: ScheduledTheme) {
    const others = content.themes.filter(({ id }) => id !== theme.id);
    const isTaken = others.some(
      (other) => other.release === theme.release && isOverlapping(other, theme),
    );
    // The same cards cannot be in two featured packs at once
    if (isTaken) return yield* new Refused({ reason: "already_scheduled" });
    return {
      ...content,
      themes: [...others, theme].toSorted(
        (one, other) => one.startsOn.localeCompare(other.startsOn) || one.id - other.id,
      ),
      lastThemeId: Math.max(content.lastThemeId, theme.id),
    };
  });

  /** Putting a new theme on the schedule also releases it. */
  const addTheme = (admin: Admin, theme: Omit<ScheduledTheme, "id">) =>
    edit(
      admin,
      Effect.fnUntraced(function* (content) {
        const isTheRelease = eq(themeReleases.id, theme.release);
        const [ready] = yield* db
          .select({ id: themeReleases.id })
          .from(themeReleases)
          .innerJoin(themes, eq(themes.releaseId, themeReleases.id))
          .innerJoin(cardDesigns, eq(cardDesigns.themeCode, themes.code))
          .where(and(isTheRelease, eq(themeReleases.isLimited, true)))
          .limit(1)
          .pipe(Effect.orDie);
        if (ready === undefined) return yield* new Refused({ reason: "cannot_be_sold" });
        yield* db
          .update(themeReleases)
          .set({ isReleased: true })
          .where(isTheRelease)
          .pipe(Effect.orDie);
        return yield* schedule(content, { ...theme, id: content.lastThemeId + 1 });
      }),
    );

  const moveTheme = (
    admin: Admin,
    id: number,
    dates: Pick<ScheduledTheme, "startsOn" | "endsOn">,
  ) =>
    edit(
      admin,
      Effect.fnUntraced(function* (content) {
        const theme = content.themes.find((scheduled) => scheduled.id === id);
        if (theme === undefined) return yield* new Refused({ reason: "not_on_schedule" });
        return yield* schedule(content, { ...theme, ...dates });
      }),
    );

  const removeTheme = (admin: Admin, id: number) =>
    edit(admin, (content) =>
      Effect.succeed({ ...content, themes: content.themes.filter((theme) => theme.id !== id) }),
    );

  const scheduleEvent = Effect.fnUntraced(function* (content: GameContent, run: EventRun) {
    const others = content.events.filter(({ id }) => id !== run.id);
    if (others.some((other) => isClashing(other, run)))
      return yield* new Refused({ reason: CLASHES[run.kind] });
    return {
      ...content,
      events: [...others, run].toSorted((one, other) => one.startsAt.localeCompare(other.startsAt)),
      lastEventId: Math.max(content.lastEventId, run.id),
    };
  });

  /** Can also make a banner for the lobby, which leads to the event for as long as that is on. */
  const addEvent = (
    admin: Admin,
    run: Omit<EventRun, "id">,
    banner: Pick<NewsDesign, "name" | "picture" | "eventPicture"> | null = null,
  ) =>
    transaction(
      Effect.gen(function* () {
        yield* edit(
          admin,
          Effect.fnUntraced(function* (content) {
            const { events } = (yield* draft.catalogs).draft;
            // Events without a banner are not in the catalog
            if (!events.some((event) => isRunOf(run, event)))
              return yield* new Refused({ reason: "no_banner" });
            return yield* scheduleEvent(content, { ...run, id: content.lastEventId + 1 });
          }),
        );
        if (banner === null) return;
        const { content } = yield* draft.current;
        yield* news.save(admin, null, {
          ...banner,
          language: "all",
          link: { kind: "event", run: content.lastEventId },
          times: { kind: "event" },
        });
      }),
    );

  const moveEvent = (admin: Admin, id: number, dates: Pick<EventRun, "startsAt" | "endsAt">) =>
    edit(
      admin,
      Effect.fnUntraced(function* (content) {
        const run = content.events.find((scheduled) => scheduled.id === id);
        if (run === undefined) return yield* new Refused({ reason: "not_on_schedule" });
        return yield* scheduleEvent(content, { ...run, ...dates });
      }),
    );

  const removeEvent = (admin: Admin, id: number) =>
    edit(admin, (content) =>
      Effect.succeed({ ...content, events: content.events.filter((run) => run.id !== id) }),
    );

  /** Players can get these gifts right after the next publication, so everything in them has to be in the game. */
  const savePlayerGifts = (
    admin: Admin,
    gifts: Pick<GameContent, "welcome"> | Pick<GameContent, "comeback">,
  ) =>
    edit(
      admin,
      Effect.fnUntraced(function* (content) {
        const { hasPrize } = availabilityIn((yield* draft.live).catalog);
        const prizes = "welcome" in gifts ? gifts.welcome.days.flat() : gifts.comeback.gifts;
        if (!prizes.every(hasPrize)) return yield* new Refused({ reason: "unknown_prize" });
        return { ...content, ...gifts };
      }),
    );

  /** Finishes the draft that was on the screen, unless it has changed since. */
  const finish = <A, E>(version: number, use: (content: GameContent) => Effect.Effect<A, E>) =>
    transaction(
      Effect.gen(function* () {
        const saved = yield* draft.lock;
        if (saved.version !== version) return yield* new Refused({ reason: "draft_changed" });
        return yield* use(saved.content);
      }),
    );

  /** Gives everyone a card for each new place in their decks, which would be weaker with an empty one. */
  const welcome = Effect.fnUntraced(function* (
    newcomers: ReadonlyArray<Newcomer>,
    revisionId: number,
  ) {
    const now = yield* DateTime.now;
    const createdAt = DateTime.formatIso(now);
    const expiresAt = DateTime.formatIso(DateTime.add(now, WELCOME_CARDS_KEPT_FOR));
    yield* Effect.forEach(newcomers, ({ name, group, card }) => {
      const gift: Gift = {
        kind: "cards",
        item: SINGLE_CARDS,
        cards: [{ cardCode: card, grade: 0, level: 1 }],
      };
      return db.execute(sql`
        insert into mail (player_id, gift, subject, description, revision_id, created_at, expires_at)
        select ${players.id}, ${JSON.stringify(gift)}::jsonb, ${`${name} joined ${group}`},
          'A card for the new place in your deck.', ${revisionId}, ${createdAt}::timestamptz,
          ${expiresAt}::timestamptz
        from ${players} where ${players.nickname} is not null`);
    });
  }, Effect.orDie);

  /** Turns every copy of a card that leaves the game into another one, also in the card book and the mailbox. */
  const replaceCards = Effect.fnUntraced(function* (swaps: ReadonlyArray<ReplacedCard>) {
    yield* Effect.forEach(
      swaps,
      Effect.fnUntraced(function* ({ from, to }) {
        yield* db
          .update(cards)
          .set({ cardCode: to, isEquipped: false })
          .where(eq(cards.cardCode, from));
        yield* db.execute(sql`
          insert into card_book (player_id, card_code, grade, created_at)
          select player_id, ${to}::int, grade, created_at from card_book where card_code = ${from}
          on conflict (player_id, card_code)
          do update set grade = greatest(card_book.grade, excluded.grade)`);
        yield* db.delete(cardBook).where(eq(cardBook.cardCode, from));
        const contains = JSON.stringify([{ cardCode: from }]);
        yield* db.execute(sql`
          update mail set gift = jsonb_set(gift, '{cards}', (
            select jsonb_agg(case when card->>'cardCode' = ${`${from}`}
              then jsonb_set(card, '{cardCode}', to_jsonb(${to}::int)) else card end)
            from jsonb_array_elements(gift->'cards') card))
          where taken_at is null and gift->'cards' @> ${contains}::jsonb`);
      }),
    );
  }, Effect.orDie);

  const publish = Effect.fn("ContentEditor.publish")((admin: Admin, version: number) =>
    finish(
      version,
      Effect.fnUntraced(function* (content) {
        const live = yield* draft.live;
        const { catalog, newcomers, replaced, unequipped } = (yield* draft.catalogs).next;
        const releases = new Map(catalog.releases.map((release) => [release.id, release]));
        const isSellable = content.themes.every(({ release: id }) => {
          const release = releases.get(id);
          return release !== undefined && (release.tenOffer ?? release.tenPicture) !== null;
        });
        if (!isSellable) return yield* new Refused({ reason: "schedule_not_ready" });

        const publishedAt = DateTime.toDateUtc(yield* DateTime.now);
        const known = new Set(live.catalog.releases.map(({ id }) => id));
        const added = [...releases.keys()].filter((id) => !known.has(id));
        yield* db
          .update(themeReleases)
          .set({ releasedAt: publishedAt })
          .where(inArray(themeReleases.id, added))
          .pipe(Effect.orDie);
        const [revision] = yield* db
          .insert(contentRevisions)
          .values({ content, catalog, publishedBy: admin.id, publishedAt })
          .returning({ id: contentRevisions.id })
          .pipe(Effect.orDie);
        if (revision === undefined) return yield* Effect.die("insert returned nothing");
        yield* welcome(newcomers, revision.id);
        yield* replaceCards(replaced);
        yield* db
          .update(cards)
          .set({ isEquipped: false })
          .where(inArray(cards.cardCode, [...unequipped]))
          .pipe(Effect.orDie);
        const changes = [
          ...findChanges(live.content, content),
          ...findCatalogChanges(live.catalog, catalog),
        ];
        yield* log.record(admin, { kind: "published", revision: revision.id, changes });
      }),
    ),
  );

  /** Makes the schedules, the shop and song rewards the same as what is live. IDs that were given out stay used. */
  const discard = Effect.fn("ContentEditor.discard")((admin: Admin, version: number) =>
    finish(
      version,
      Effect.fnUntraced(function* (content) {
        const { content: live } = yield* draft.live;
        const { lastThemeId, lastEventId } = content;
        yield* save({ ...live, lastThemeId, lastEventId }, version + 1);
        const changes = findChanges(live, content);
        yield* log.record(admin, { kind: "draft_discarded", changes });
      }),
    ),
  );

  return {
    read,
    history,
    edit,
    addTheme,
    moveTheme,
    removeTheme,
    addEvent,
    moveEvent,
    removeEvent,
    savePlayerGifts,
    publish,
    discard,
  };
});

/** The draft that all admins work on, and its publication. */
export class ContentEditor extends Context.Service<ContentEditor, Effect.Success<typeof make>>()(
  "@sslo/admin/ContentEditor",
) {
  static readonly layer = Layer.effect(ContentEditor, make);
}
