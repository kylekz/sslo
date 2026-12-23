import type { Admin } from "@sslo/auth/AdminSessions";
import { customCardCode, FIRST_CUSTOM_THEME, isCustomTheme } from "@sslo/content/customThemes";
import { Database } from "@sslo/database/Database";
import { cardDesigns, contentDraft, themeReleases, themes } from "@sslo/database/schema";
import { and, asc, eq, gte, isNull, max, or, sql } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schema } from "effect";
import { ActivityLog } from "./activityLog.server";
import { GameTables } from "./gameTables.server";
import { Pictures } from "./pictures.server";

const SAMPLES = 4;

/** Players may own its cards, or it came with the original game. */
export class ThemeIsFinal extends Schema.TaggedError<ThemeIsFinal>()("ThemeIsFinal", {}) {}

export class ThemeIsScheduled extends Schema.TaggedError<ThemeIsScheduled>()(
  "ThemeIsScheduled",
  {},
) {}

export type ThemeLook = {
  readonly name: string;
  readonly frame: number;
  /** The name as pictures, which the browser draws. */
  readonly smallName: Uint8Array;
  readonly largeName: Uint8Array;
};

export type CardUpload = {
  readonly theme: number;
  readonly member: number;
  readonly isPrism: boolean;
  readonly small: Uint8Array;
  readonly large: Uint8Array;
};

export type ShopPictures = {
  readonly ten: Uint8Array;
  readonly one: Uint8Array;
  /** Fills the shelf behind either of them. */
  readonly backdrop: Uint8Array;
};

type Design = typeof cardDesigns.$inferSelect;

/** Changes with the picture, so the browser can keep each one. */
const addressOf = ({ code, largePicture }: Design): string =>
  `/pictures/${code}?v=${Bun.hash.crc32(largePicture).toString(16)}`;

const make = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  const { groups } = yield* GameTables;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;
  const groupsByCode = new Map(groups.map((group) => [group.code, group]));

  /** All releases with the names of their themes, the ones that came out last first. */
  const list = Effect.fn("ThemeLibrary.list")(function* () {
    const themeRows = yield* db
      .select({ theme: themes, release: themeReleases })
      .from(themes)
      .innerJoin(themeReleases, eq(themeReleases.id, themes.releaseId))
      .orderBy(asc(themes.code));
    const cards = Map.groupBy(
      yield* db.select().from(cardDesigns).orderBy(asc(cardDesigns.code)),
      (card) => card.themeCode,
    );
    const releases = Map.groupBy(themeRows, ({ release }) => release.id);
    return Array.from(releases, ([id, rows]) => {
      const own = rows.flatMap(({ theme }) => cards.get(theme.code) ?? []);
      const groupCode = rows[0]?.theme.groupCode ?? 0;
      return {
        id,
        themes: rows.map(({ theme }) => ({ code: theme.code, name: theme.name })),
        name: rows.map(({ theme }) => theme.name).join(" + "),
        groupCode,
        group: groupsByCode.get(groupCode)?.name ?? "Unknown",
        cards: own.length,
        pictures: own
          .filter(({ isPrism }) => !isPrism)
          .slice(0, SAMPLES)
          .map(addressOf),
        isCustom: isCustomTheme(id),
        isPublished: rows.some(({ release }) => release.publishedAt !== null),
        /** A release that was sold before already has pictures for the shop. */
        needsShopPictures: rows.every(
          ({ release }) =>
            release.tenOffer === null &&
            (release.publishedAt === null || release.tenPicture === null),
        ),
        releasedAt: rows[0]?.release.createdAt.getTime() ?? 0,
      };
    }).toSorted((one, other) => other.releasedAt - one.releasedAt || one.id - other.id);
  }, Effect.orDie);

  const find = Effect.fn("ThemeLibrary.find")(function* (code: number) {
    const [found] = yield* db
      .select({ theme: themes, publishedAt: themeReleases.publishedAt })
      .from(themes)
      .innerJoin(themeReleases, eq(themeReleases.id, themes.releaseId))
      .where(eq(themes.code, code));
    if (found === undefined) return undefined;
    const { theme, publishedAt } = found;
    const cards = yield* db.select().from(cardDesigns).where(eq(cardDesigns.themeCode, code));
    const group = groupsByCode.get(theme.groupCode);
    const pictureOf = (member: number, isPrism: boolean) => {
      const card = cards.find((row) => row.memberCode === member && row.isPrism === isPrism);
      return card === undefined ? null : addressOf(card);
    };
    return {
      code,
      name: theme.name,
      group: group?.name ?? "Unknown",
      frame: theme.frame,
      isEditable: isCustomTheme(code) && publishedAt === null,
      isCustom: isCustomTheme(code),
      members: (group?.members ?? []).map((member) => ({
        ...member,
        normal: pictureOf(member.code, false),
        prism: pictureOf(member.code, true),
      })),
    };
  }, Effect.orDie);

  /** Edge styles by the theme that has them. */
  const frames = db
    .select({ frame: themes.frame, name: themes.name })
    .from(themes)
    .where(sql`${themes.frame} > 0 and ${themes.code} < ${FIRST_CUSTOM_THEME}`)
    .orderBy(themes.name)
    .pipe(Effect.orDie);

  /** Keeps a theme from being published while it is changed, and refuses if it already was. */
  const lock = Effect.fnUntraced(function* (code: number) {
    const [release] = yield* db
      .select()
      .from(themeReleases)
      .where(
        and(
          eq(themeReleases.id, code),
          gte(themeReleases.id, FIRST_CUSTOM_THEME),
          isNull(themeReleases.publishedAt),
        ),
      )
      .for("update")
      .pipe(Effect.orDie);
    const [theme] = yield* db.select().from(themes).where(eq(themes.code, code)).pipe(Effect.orDie);
    if (release === undefined || theme === undefined) return yield* new ThemeIsFinal();
    return theme;
  });

  const saveNames = ({ smallName, largeName }: ThemeLook) =>
    Effect.all({
      smallName: pictures.save("smallName", smallName),
      largeName: pictures.save("largeName", largeName),
    });

  const create = Effect.fn("ThemeLibrary.create")(
    (admin: Admin, groupCode: number, look: ThemeLook) =>
      transaction(
        Effect.gen(function* () {
          if (!groupsByCode.has(groupCode)) return yield* Effect.die("there is no such group");
          const names = yield* saveNames(look);
          // Two admins could otherwise get the same number
          yield* db
            .execute(sql`lock table ${themeReleases} in share row exclusive mode`)
            .pipe(Effect.orDie);
          const [last] = yield* db
            .select({ id: max(themeReleases.id) })
            .from(themeReleases)
            .pipe(Effect.orDie);
          const code = Math.max((last?.id ?? 0) + 1, FIRST_CUSTOM_THEME);
          const createdAt = DateTime.toDateUtc(yield* DateTime.now);
          yield* db.insert(themeReleases).values({ id: code, createdAt }).pipe(Effect.orDie);
          yield* db
            .insert(themes)
            .values({
              code,
              releaseId: code,
              name: look.name,
              groupCode,
              frame: look.frame,
              ...names,
            })
            .pipe(Effect.orDie);
          yield* log.record(admin, { kind: "theme_created", name: look.name });
          return code;
        }),
      ),
  );

  const changeLook = Effect.fn("ThemeLibrary.changeLook")(
    (admin: Admin, code: number, look: ThemeLook) =>
      transaction(
        Effect.gen(function* () {
          yield* lock(code);
          const names = yield* saveNames(look);
          yield* db
            .update(themes)
            .set({ name: look.name, frame: look.frame, ...names })
            .where(eq(themes.code, code))
            .pipe(Effect.orDie);
          yield* log.record(admin, { kind: "theme_changed", name: look.name });
        }),
      ),
  );

  /** Every member needs a prism card too. It shares the picture of the normal one until it gets its own. */
  const putCard = Effect.fn("ThemeLibrary.putCard")(
    ({ theme: code, member, isPrism, small, large }: CardUpload) =>
      transaction(
        Effect.gen(function* () {
          const theme = yield* lock(code);
          const members = groupsByCode.get(theme.groupCode)?.members ?? [];
          const position = members.findIndex((candidate) => candidate.code === member);
          if (position === -1) return yield* Effect.die("the member is not in this group");
          const paths = {
            smallPicture: yield* pictures.save("smallCard", small),
            largePicture: yield* pictures.save("largeCard", large),
          };
          const isOwn = and(eq(cardDesigns.themeCode, code), eq(cardDesigns.memberCode, member));
          const existing = yield* db.select().from(cardDesigns).where(isOwn).pipe(Effect.orDie);
          const normal = existing.find((card) => !card.isPrism);
          const prism = existing.find((card) => card.isPrism);
          const isShared = prism === undefined || prism.largePicture === normal?.largePicture;
          const kinds = isPrism ? [true] : isShared ? [false, true] : [false];
          // A prism card alone would leave the member without a normal one
          if (isPrism && normal === undefined) kinds.push(false);
          yield* db
            .insert(cardDesigns)
            .values(
              kinds.map((kind) => ({
                code: customCardCode(code, position, kind),
                themeCode: code,
                memberCode: member,
                isPrism: kind,
                ...paths,
              })),
            )
            .onConflictDoUpdate({ target: cardDesigns.code, set: paths })
            .pipe(Effect.orDie);
        }),
      ),
  );

  /** Can be done again until the release is published. */
  const putShopPictures = Effect.fn("ThemeLibrary.putShopPictures")(
    (releaseId: number, { ten, one, backdrop }: ShopPictures) =>
      transaction(
        Effect.gen(function* () {
          const paths = {
            tenPicture: yield* pictures.save("shopPack", ten),
            onePicture: yield* pictures.save("shopPack", one),
            backdrop: yield* pictures.save("shopBackdrop", backdrop),
          };
          yield* db
            .update(themeReleases)
            .set(paths)
            .where(
              and(
                eq(themeReleases.id, releaseId),
                isNull(themeReleases.tenOffer),
                or(isNull(themeReleases.publishedAt), isNull(themeReleases.tenPicture)),
              ),
            )
            .pipe(Effect.orDie);
        }),
      ),
  );

  const removeCards = Effect.fn("ThemeLibrary.removeCards")((code: number, member: number) =>
    transaction(
      Effect.gen(function* () {
        yield* lock(code);
        yield* db
          .delete(cardDesigns)
          .where(and(eq(cardDesigns.themeCode, code), eq(cardDesigns.memberCode, member)))
          .pipe(Effect.orDie);
      }),
    ),
  );

  const remove = Effect.fn("ThemeLibrary.remove")((admin: Admin, code: number) =>
    transaction(
      Effect.gen(function* () {
        const theme = yield* lock(code);
        const [draft] = yield* db.select().from(contentDraft).pipe(Effect.orDie);
        if (draft?.content.themes.some(({ release }) => release === code))
          return yield* new ThemeIsScheduled();
        yield* db.delete(themeReleases).where(eq(themeReleases.id, code)).pipe(Effect.orDie);
        yield* log.record(admin, { kind: "theme_deleted", name: theme.name });
      }),
    ),
  );

  /** The picture of a card, original or not. */
  const cardPicture = Effect.fn("ThemeLibrary.cardPicture")(function* (code: number) {
    const [card] = yield* db
      .select({ path: cardDesigns.largePicture })
      .from(cardDesigns)
      .where(eq(cardDesigns.code, code))
      .pipe(Effect.orDie);
    return card && (yield* pictures.read(card.path));
  });

  return {
    list,
    find,
    frames,
    create,
    changeLook,
    putCard,
    putShopPictures,
    removeCards,
    remove,
    cardPicture,
  };
});

export type Release = Effect.Success<ReturnType<Effect.Success<typeof make>["list"]>>[number];

/** Limited themes: the ones of the original game, and the ones admins make. */
export class ThemeLibrary extends Context.Service<ThemeLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/ThemeLibrary",
) {
  static readonly layer = Layer.effect(ThemeLibrary, make);
}
