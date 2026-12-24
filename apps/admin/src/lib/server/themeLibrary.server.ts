import type { Admin } from "@sslo/auth/AdminSessions";
import type { AdminAction } from "@sslo/content/adminActions";
import {
  type CardDesign,
  FIRST_NEW_CODE,
  type GameCatalog,
  isSolo,
  memberNames,
  themesIn,
} from "@sslo/content/catalog";
import { hasSamePictures } from "@sslo/content/catalogChanges";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { cardDesigns, contentDraft, themeReleases, themes } from "@sslo/database/schema";
import { and, eq, isNull, max } from "drizzle-orm";
import { Context, DateTime, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { addressOf, Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

const SAMPLES = 4;

export type ThemeLook = {
  readonly name: string;
  readonly group: number;
  readonly edges: number;
  /** The name as pictures, which the browser draws. */
  readonly smallName: Uint8Array;
  readonly largeName: Uint8Array;
};

/** The name of a theme as pictures. Without one of them, the old one stays. */
export type Lettering = Partial<Pick<ThemeLook, "smallName" | "largeName">>;

type CardPicture = { readonly small: Uint8Array; readonly large: Uint8Array };

export type CardUpload = {
  readonly theme: number;
  readonly member: number;
  /** Without one, only the prism card gets a new picture. */
  readonly normal: CardPicture | undefined;
  readonly prism: CardPicture;
};

export type ShopPictures = {
  readonly ten: Uint8Array;
  readonly one: Uint8Array;
  /** Fills the shelf behind either of them. */
  readonly backdrop: Uint8Array;
};

/** Whether players have it, will get it with the next publication, or only admins know about it. */
export type Status = "live" | "released" | "draft";

/** Themes nobody has yet come first in lists, and the regular ones of the original game last. */
const newness = ({ status, releasedAt }: { status: Status; releasedAt: number | null }): number =>
  status === "live" ? (releasedAt ?? 0) : Number.MAX_SAFE_INTEGER;

type ThemeChange = Extract<AdminAction, { kind: "catalog_changed" }>["change"];

const make = Effect.gen(function* () {
  const database = yield* Database;
  const { db } = database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  const statusOf = (live: GameCatalog, released: ReadonlySet<number>, id: number): Status => {
    if (live.releases.some((release) => release.id === id)) return "live";
    return released.has(id) ? "released" : "draft";
  };

  /** All releases with the names of their themes, the newest first. */
  const list = Effect.fn("ThemeLibrary.list")(function* () {
    const { live, draft: catalog, released } = yield* draft.catalogs;
    const groupNames = new Map(catalog.groups.map(({ code, name }) => [code, name]));
    return catalog.releases
      .map((release) => {
        const cards = release.themes.flatMap((theme) => theme.cards);
        const groupCode = release.themes[0]?.group ?? 0;
        const status = statusOf(live, released, release.id);
        return {
          id: release.id,
          themes: release.themes.map(({ code, name }) => ({ code, name })),
          name: release.themes.map(({ name }) => name).join(" + "),
          groupCode,
          group: groupNames.get(groupCode) ?? "Unknown",
          isLimited: release.isLimited,
          status,
          cards: cards.length,
          pictures: cards
            .filter(({ isPrism }) => !isPrism)
            .slice(0, SAMPLES)
            .map(({ large }) => addressOf(large)),
          /** A release that was sold before already has pictures for the shop. */
          needsShopPictures:
            release.isLimited &&
            release.tenOffer === null &&
            (status !== "live" || release.tenPicture === null),
          releasedAt: release.releasedAt,
        };
      })
      .toSorted((one, other) => newness(other) - newness(one) || one.id - other.id);
  });

  const find = Effect.fn("ThemeLibrary.find")(function* (code: number) {
    const { live, draft: catalog, released, next } = yield* draft.catalogs;
    const release = catalog.releases.find(({ themes: all }) => all.some((t) => t.code === code));
    const theme = release?.themes.find((candidate) => candidate.code === code);
    const group = catalog.groups.find((candidate) => candidate.code === theme?.group);
    if (release === undefined || theme === undefined || group === undefined) return undefined;

    const names = memberNames(group, new Map(catalog.artists.map((row) => [row.code, row])));
    const liveCards = new Map(
      themesIn(live)
        .find((candidate) => candidate.code === code)
        ?.cards.map((card) => [card.code, card]),
    );
    const slotOf = (card: CardDesign | undefined) => {
      if (card === undefined) return null;
      const before = liveCards.get(card.code);
      const state =
        before === undefined ? "new" : hasSamePictures(before, card) ? "live" : "changed";
      return { picture: addressOf(card.large), state } as const;
    };
    return {
      code,
      release: release.id,
      name: theme.name,
      edges: theme.edges,
      smallName: addressOf(theme.smallName),
      largeName: addressOf(theme.largeName),
      group: { code: group.code, name: group.name },
      isLimited: release.isLimited,
      status: statusOf(live, released, release.id),
      /** Why the next publication would leave it out, although it is released. */
      isWaiting:
        released.has(release.id) && !next.catalog.releases.some((r) => r.id === release.id),
      members: group.members.map((member) => ({
        code: member.code,
        name: names.get(member.code) ?? "Unknown",
        normal: slotOf(theme.cards.find((row) => row.member === member.code && !row.isPrism)),
        prism: slotOf(theme.cards.find((row) => row.member === member.code && row.isPrism)),
      })),
    };
  });

  /** A theme in the database, together with what a change to it has to know. */
  const locate = Effect.fnUntraced(function* (code: number) {
    const [found] = yield* db
      .select()
      .from(themes)
      .innerJoin(themeReleases, eq(themeReleases.id, themes.releaseId))
      .where(eq(themes.code, code))
      .pipe(Effect.orDie);
    if (found === undefined) return yield* Effect.die("there is no such theme");
    const { catalog } = yield* draft.live;
    const isLive = catalog.releases.some(({ id }) => id === found.theme_releases.id);
    return { theme: found.themes, release: found.theme_releases, isLive, live: catalog };
  });

  const record = (admin: Admin, what: ThemeChange, name: string) =>
    log.record(admin, { kind: "catalog_changed", subject: "theme", change: what, name });

  const saveNames = ({ smallName, largeName }: ThemeLook) =>
    Effect.all({
      smallName: pictures.save("smallName", smallName),
      largeName: pictures.save("largeName", largeName),
    });

  const create = Effect.fn("ThemeLibrary.create")(
    (admin: Admin, isLimited: boolean, look: ThemeLook) =>
      draft.change(
        Effect.gen(function* () {
          const names = yield* saveNames(look);
          const [last] = yield* db
            .select({ id: max(themeReleases.id) })
            .from(themeReleases)
            .pipe(Effect.orDie);
          const code = Math.max((last?.id ?? 0) + 1, FIRST_NEW_CODE);
          const createdAt = DateTime.toDateUtc(yield* DateTime.now);
          yield* db
            .insert(themeReleases)
            .values({ id: code, isLimited, createdAt })
            .pipe(Effect.orDie);
          yield* db
            .insert(themes)
            .values({
              code,
              releaseId: code,
              name: look.name,
              groupCode: look.group,
              edgesCode: look.edges,
              ...names,
            })
            .pipe(Effect.orDie);
          yield* record(admin, "created", look.name);
          return code;
        }),
      ),
  );

  /**
   * Gives every card to the same artist's place in another group. Artists who are not in that group lose their cards of
   * this theme, and players who own one get another regular card of theirs when this is published.
   */
  const move = Effect.fnUntraced(function* (code: number, groupCode: number) {
    const { catalog } = yield* readCatalog().pipe(Effect.provideService(Database, database));
    const { live, isLive } = yield* locate(code);
    const theme = themesIn(catalog).find((candidate) => candidate.code === code);
    const target = catalog.groups.find((group) => group.code === groupCode);
    const source = catalog.groups.find((group) => group.code === theme?.group);
    if (theme === undefined || target === undefined || source === undefined)
      return yield* Effect.die("there is no such theme or group");
    if (isSolo(target) || isSolo(source)) return yield* new Refused({ reason: "solo_group" });

    const artistOf = new Map(
      [...live.groups, ...catalog.groups].flatMap(({ members }) =>
        members.map((member) => [member.code, member.artist] as const),
      ),
    );
    const placeOf = new Map(target.members.map(({ code: member, artist }) => [artist, member]));
    const liveCards = themesIn(live).find((candidate) => candidate.code === code)?.cards ?? [];
    // Someone who had to leave with an earlier move may be back
    const known = new Set(theme.cards.map((card) => card.code));
    const cards = [...theme.cards, ...liveCards.filter((card) => !known.has(card.code))].map(
      (card) => ({ ...card, place: placeOf.get(artistOf.get(card.member) ?? 0) }),
    );

    const regular = catalog.releases
      .filter(
        ({ isLimited, id }) => !isLimited && live.releases.some((published) => published.id === id),
      )
      .flatMap(({ themes: all }) => all.filter((other) => other.code !== code))
      .flatMap((other) => other.cards);
    const isStuck = liveCards.some(
      (card) =>
        cards.find((row) => row.code === card.code)?.place === undefined &&
        !regular.some((row) => row.member === card.member && row.isPrism === card.isPrism),
    );
    if (isLive && isStuck) return yield* new Refused({ reason: "owned_cards" });

    yield* db.delete(cardDesigns).where(eq(cardDesigns.themeCode, code)).pipe(Effect.orDie);
    yield* db.update(themes).set({ groupCode }).where(eq(themes.code, code)).pipe(Effect.orDie);
    const placed = cards.flatMap(({ place, ...card }) =>
      place === undefined
        ? []
        : [
            {
              code: card.code,
              themeCode: code,
              memberCode: place,
              isPrism: card.isPrism,
              smallPicture: card.small,
              largePicture: card.large,
            },
          ],
    );
    if (placed.length > 0) yield* db.insert(cardDesigns).values(placed).pipe(Effect.orDie);
  });

  const change = Effect.fn("ThemeLibrary.change")((admin: Admin, code: number, look: ThemeLook) =>
    draft.change(
      Effect.gen(function* () {
        const { theme } = yield* locate(code);
        // Many themes have lettering that somebody designed, so it only changes with the name
        const names = look.name === theme.name ? {} : yield* saveNames(look);
        yield* db
          .update(themes)
          .set({ name: look.name, edgesCode: look.edges, ...names })
          .where(eq(themes.code, code))
          .pipe(Effect.orDie);
        if (theme.groupCode !== look.group) yield* move(code, look.group);
        yield* record(admin, "changed", look.name);
      }),
    ),
  );

  const putLettering = Effect.fn("ThemeLibrary.putLettering")(
    (admin: Admin, code: number, { smallName, largeName }: Lettering) =>
      draft.change(
        Effect.gen(function* () {
          const { theme } = yield* locate(code);
          yield* db
            .update(themes)
            .set({
              ...(smallName && { smallName: yield* pictures.save("smallName", smallName) }),
              ...(largeName && { largeName: yield* pictures.save("largeName", largeName) }),
            })
            .where(eq(themes.code, code))
            .pipe(Effect.orDie);
          yield* record(admin, "changed", theme.name);
        }),
      ),
  );

  /** Decides whether the next publication brings a new theme to players. */
  const setReleased = Effect.fn("ThemeLibrary.setReleased")(
    (admin: Admin, code: number, isReleased: boolean) =>
      draft.change(
        Effect.gen(function* () {
          const { theme, release, isLive } = yield* locate(code);
          if (isLive) return yield* new Refused({ reason: "is_live" });
          if (!isReleased && (yield* isScheduled(release.id)))
            return yield* new Refused({ reason: "is_scheduled" });
          if (isReleased && (yield* countCards(code)) === 0)
            return yield* new Refused({ reason: "no_cards" });
          yield* db
            .update(themeReleases)
            .set({ isReleased })
            .where(eq(themeReleases.id, release.id))
            .pipe(Effect.orDie);
          yield* record(admin, isReleased ? "released" : "held_back", theme.name);
        }),
      ),
  );

  const countCards = (code: number) =>
    db.$count(cardDesigns, eq(cardDesigns.themeCode, code)).pipe(Effect.orDie);

  const isScheduled = Effect.fnUntraced(function* (release: number) {
    const [row] = yield* db.select().from(contentDraft).pipe(Effect.orDie);
    return row?.content.themes.some((scheduled) => scheduled.release === release) ?? false;
  });

  /**
   * A new photo also changes the prism card, which the browser draws from it. That stops once an admin has chosen
   * another picture for the prism card.
   */
  const putCard = Effect.fn("ThemeLibrary.putCard")(
    ({ theme: code, member, normal, prism }: CardUpload) =>
      draft.change(
        Effect.gen(function* () {
          const save = ({ small, large }: CardPicture) =>
            Effect.all({
              smallPicture: pictures.save("smallCard", small),
              largePicture: pictures.save("largeCard", large),
            });
          const isOwn = and(eq(cardDesigns.themeCode, code), eq(cardDesigns.memberCode, member));
          const existing = yield* db.select().from(cardDesigns).where(isOwn).pipe(Effect.orDie);
          const prismPaths = yield* save(prism);
          const isChosen = existing.some((card) => card.isPrism && card.isOwnPicture);
          const changed = [];
          if (normal === undefined) {
            changed.push({ isPrism: true, isOwnPicture: true, ...prismPaths });
            // A prism card alone would leave the member without a normal one
            if (existing.length === 0)
              changed.push({ isPrism: false, isOwnPicture: false, ...prismPaths });
          } else {
            changed.push({ isPrism: false, isOwnPicture: false, ...(yield* save(normal)) });
            if (!isChosen) changed.push({ isPrism: true, isOwnPicture: false, ...prismPaths });
          }

          const [last] = yield* db
            .select({ code: max(cardDesigns.code) })
            .from(cardDesigns)
            .pipe(Effect.orDie);
          const next = Math.max((last?.code ?? 0) + 1, FIRST_NEW_CODE);
          for (const [index, { isPrism, ...picture }] of changed.entries()) {
            yield* db
              .insert(cardDesigns)
              .values({
                code: next + index,
                themeCode: code,
                memberCode: member,
                isPrism,
                ...picture,
              })
              .onConflictDoUpdate({
                target: [cardDesigns.themeCode, cardDesigns.memberCode, cardDesigns.isPrism],
                set: picture,
              })
              .pipe(Effect.orDie);
          }
        }),
      ),
  );

  /** Can be done again until the release is published. It is part of publishing, so it is no change of the draft. */
  const putShopPictures = Effect.fn("ThemeLibrary.putShopPictures")(function* (
    releaseId: number,
    { ten, one, backdrop }: ShopPictures,
  ) {
    const paths = {
      tenPicture: yield* pictures.save("shopPack", ten),
      onePicture: yield* pictures.save("shopPack", one),
      backdrop: yield* pictures.save("shopBackdrop", backdrop),
    };
    yield* db
      .update(themeReleases)
      .set(paths)
      .where(and(eq(themeReleases.id, releaseId), isNull(themeReleases.tenOffer)))
      .pipe(Effect.orDie);
  });

  /** Goes back to the cards players have now. Members without one lose their new cards. */
  const undoCards = Effect.fn("ThemeLibrary.undoCards")((code: number, member: number) =>
    draft.change(
      Effect.gen(function* () {
        const { live } = yield* locate(code);
        const theme = themesIn(live).find((candidate) => candidate.code === code);
        const before = new Map(theme?.cards.map((card) => [card.code, card]));
        const isOwn = and(eq(cardDesigns.themeCode, code), eq(cardDesigns.memberCode, member));
        for (const card of yield* db.select().from(cardDesigns).where(isOwn).pipe(Effect.orDie)) {
          const old = before.get(card.code);
          const isCard = eq(cardDesigns.code, card.code);
          yield* (
            old === undefined
              ? db.delete(cardDesigns).where(isCard)
              : db
                  .update(cardDesigns)
                  .set({ smallPicture: old.small, largePicture: old.large, isOwnPicture: false })
                  .where(isCard)
          ).pipe(Effect.orDie);
        }
      }),
    ),
  );

  const remove = Effect.fn("ThemeLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { theme, release, isLive } = yield* locate(code);
        if (isLive) return yield* new Refused({ reason: "is_live" });
        if (yield* isScheduled(release.id)) return yield* new Refused({ reason: "is_scheduled" });
        yield* db.delete(themeReleases).where(eq(themeReleases.id, release.id)).pipe(Effect.orDie);
        yield* record(admin, "deleted", theme.name);
      }),
    ),
  );

  return {
    list,
    find,
    create,
    change,
    putLettering,
    setReleased,
    putCard,
    putShopPictures,
    undoCards,
    remove,
  };
});

export type Release = Effect.Success<ReturnType<Effect.Success<typeof make>["list"]>>[number];
export type ThemeDetails = NonNullable<
  Effect.Success<ReturnType<Effect.Success<typeof make>["find"]>>
>;

/** Themes and their cards, regular and limited. The ones of the original game are just the first of them. */
export class ThemeLibrary extends Context.Service<ThemeLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/ThemeLibrary",
) {
  static readonly layer = Layer.effect(ThemeLibrary, make);
}
