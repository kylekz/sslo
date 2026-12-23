import { FIRST_CUSTOM_THEME } from "@sslo/content/customThemes";
import { Database } from "@sslo/database/Database";
import { cardDesigns, themeReleases, themes } from "@sslo/database/schema";
import { lt } from "drizzle-orm";
import { Effect, FileSystem, Schema } from "effect";
import { join } from "node:path";
import { AppConfig } from "../AppConfig.ts";
import { ORIGINAL_RELEASES } from "./originalReleases.ts";

const Texts = Schema.Array(Schema.Struct({ code: Schema.Int, enUS: Schema.NullOr(Schema.String) }));

const ThemeRow = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  themeTypeCode: Schema.Int,
  nameImageSmall: Schema.String,
  nameImageLarge: Schema.String,
});

const CardRow = Schema.Struct({
  code: Schema.Int,
  theme: Schema.Int,
  groupID: Schema.Int,
  artistID: Schema.Int,
  /** 1 for prism cards. */
  type: Schema.Int,
  cardImageSmall: Schema.String,
  cardImageLarge: Schema.String,
  /** Null for cards that were never limited. */
  sellStartAt: Schema.NullOr(Schema.Finite),
});

/** Tables name files by their address on one of the original CDNs. */
const pathOf = (url: string): string => decodeURI(new URL(url).pathname).replace(/^\/cdn/, "");

/**
 * Copies the original limited themes from the game's files into the database, where the ones from the admin panel are
 * too. It only does something the first time.
 */
export const seedThemes = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  if ((yield* db.$count(themeReleases, lt(themeReleases.id, FIRST_CUSTOM_THEME))) > 0) return;

  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;
  const read = <A, I>(name: string, schema: Schema.Codec<A, I>) =>
    Effect.flatMap(
      files.readFileString(join(contentRoot, "work/catalog", `${name}.json`)),
      Schema.decodeUnknownEffect(Schema.fromJsonString(schema)),
    );
  const names = new Map((yield* read("lcd", Texts)).map(({ code, enUS }) => [code, enUS?.trim()]));
  const themeRows = new Map(
    (yield* read("tmd", Schema.Array(ThemeRow))).map((row) => [row.code, row]),
  );
  const cardRows = Map.groupBy(yield* read("cdd", Schema.Array(CardRow)), (row) => row.theme);

  const rows = ORIGINAL_RELEASES.flatMap(({ themes: codes }) =>
    codes.flatMap((code) => {
      const theme = themeRows.get(code);
      const cards = cardRows.get(code) ?? [];
      const [first] = cards;
      return theme === undefined || first === undefined
        ? []
        : [{ theme, cards, releaseId: codes[0], groupCode: first.groupID }];
    }),
  );

  yield* transaction(
    Effect.gen(function* () {
      yield* db
        .insert(themeReleases)
        .values(
          ORIGINAL_RELEASES.map(({ themes: [id], offers }) => {
            const releasedAt = new Date(cardRows.get(id)?.[0]?.sellStartAt ?? 0);
            return {
              id,
              tenOffer: offers?.ten,
              oneOffer: offers?.one,
              publishedAt: releasedAt,
              createdAt: releasedAt,
            };
          }),
        )
        .onConflictDoNothing();
      yield* db
        .insert(themes)
        .values(
          rows.map(({ theme, releaseId, groupCode }) => ({
            code: theme.code,
            releaseId,
            name: names.get(theme.localeName) ?? `Theme ${theme.code}`,
            groupCode,
            frame: theme.themeTypeCode,
            smallName: pathOf(theme.nameImageSmall),
            largeName: pathOf(theme.nameImageLarge),
          })),
        )
        .onConflictDoNothing();
      yield* db
        .insert(cardDesigns)
        .values(
          rows.flatMap(({ cards }) =>
            cards.map((card) => ({
              code: card.code,
              themeCode: card.theme,
              memberCode: card.artistID,
              isPrism: card.type === 1,
              smallPicture: pathOf(card.cardImageSmall),
              largePicture: pathOf(card.cardImageLarge),
            })),
          ),
        )
        .onConflictDoNothing();
    }),
  );
  yield* Effect.logInfo(`Copied ${rows.length} limited themes from the game's files`);
}).pipe(Effect.withSpan("seedThemes"));
