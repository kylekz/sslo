import { FIRST_CUSTOM_THEME } from "@sslo/content/customThemes";
import { Database } from "@sslo/database/Database";
import { cardDesigns, pictures, themeReleases, themes } from "@sslo/database/schema";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { Context, DateTime, Effect, Layer, Schedule } from "effect";
import { Catalog } from "../catalog/Catalog.ts";

const PRISM = 1;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const catalog = yield* Catalog;

  /**
   * Themes from the admin panel that were published by a moment, with their cards. The answer for a moment in the past
   * never changes, because a published theme cannot be edited.
   */
  const publishedBy = Effect.fn("CustomThemes.publishedBy")(function* (time: number) {
    const rows = yield* db
      .select({ theme: themes, card: cardDesigns, publishedAt: themeReleases.publishedAt })
      .from(themes)
      .innerJoin(themeReleases, eq(themeReleases.id, themes.releaseId))
      .innerJoin(cardDesigns, eq(cardDesigns.themeCode, themes.code))
      .where(
        and(gte(themes.code, FIRST_CUSTOM_THEME), lte(themeReleases.publishedAt, new Date(time))),
      )
      .orderBy(asc(cardDesigns.code));
    return Array.from(Map.groupBy(rows, ({ theme }) => theme.code).values(), (group) => {
      const [first] = group;
      return first === undefined
        ? undefined
        : {
            ...first.theme,
            publishedAt: first.publishedAt?.getTime() ?? 0,
            cards: group.map(({ card }) => card),
          };
    }).filter((theme) => theme !== undefined);
  }, Effect.orDie);

  /** Teaches this server the cards that were published since it started. */
  const load = Effect.fn("CustomThemes.load")(function* () {
    const { epochMilliseconds } = yield* DateTime.now;
    for (const theme of yield* publishedBy(epochMilliseconds)) {
      catalog.themes.set(theme.code, { code: theme.code, themePercentage: 0 });
      for (const card of theme.cards) {
        catalog.cards.set(card.code, {
          code: card.code,
          groupID: theme.groupCode,
          artistID: card.memberCode,
          theme: theme.code,
          type: card.isPrism ? PRISM : 0,
          // Only limited packs have it
          percentage: 0,
          intensifyPercentage: 0,
          sellStartAt: theme.publishedAt,
          sellEndAt: null,
        });
      }
    }
  });

  const releases = Effect.fn("CustomThemes.releases")((ids: ReadonlyArray<number>) =>
    db
      .select()
      .from(themeReleases)
      .where(inArray(themeReleases.id, [...ids]))
      .pipe(Effect.orDie),
  );

  /** The themes whose cards a release has, original or not. */
  const themesOf = Effect.fn("CustomThemes.themesOf")(function* (releaseId: number) {
    const rows = yield* db
      .select({ code: themes.code })
      .from(themes)
      .where(eq(themes.releaseId, releaseId));
    return rows.map(({ code }) => code);
  }, Effect.orDie);

  const picture = Effect.fn("CustomThemes.picture")(function* (hash: string) {
    const [row] = yield* db.select().from(pictures).where(eq(pictures.hash, hash));
    return row?.png;
  }, Effect.orDie);

  yield* load();
  return { publishedBy, load, releases, themesOf, picture };
});

/** A theme from the admin panel with its cards. */
export type CustomTheme = Effect.Success<
  ReturnType<Effect.Success<typeof make>["publishedBy"]>
>[number];

/** Limited themes, which live in the database so that the admin panel can add more. */
export class CustomThemes extends Context.Service<CustomThemes, Effect.Success<typeof make>>()(
  "@sslo/server/themes/CustomThemes",
) {
  static readonly layer = Layer.effect(CustomThemes, make);

  /**
   * Another server may have been the first to notice a publication. Players need longer than this to download it and
   * log in, so every server knows a card before anyone can own it.
   */
  static readonly refresh = Layer.effectDiscard(
    Effect.gen(function* () {
      const { load } = yield* CustomThemes;
      yield* Effect.forkScoped(load().pipe(Effect.repeat(Schedule.spaced("5 seconds"))));
    }),
  );
}
