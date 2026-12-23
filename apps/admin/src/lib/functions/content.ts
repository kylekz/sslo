import { ContentEditor } from "@/lib/server/contentEditor.server";
import { GameTables } from "@/lib/server/gameTables.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import {
  FeaturedPacks,
  ProductKey,
  ProductTerms,
  SongRewards,
  withTerms,
} from "@sslo/content/GameContent";
import { KoreanDay } from "@sslo/content/koreanDays";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

/** Names and original prices, which only change when the game's files do. */
export const $fetchGame = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.map(GameTables, ({ groups, products }) => ({ groups, products }))));

export const $fetchContent = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(ContentEditor, (editor) => editor.read())));

export const $fetchPublications = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(ContentEditor, (editor) => editor.history())));

const Dates = Schema.Struct({ startsOn: KoreanDay, endsOn: KoreanDay }).check(
  Schema.makeFilter(({ startsOn, endsOn }) => startsOn < endsOn),
);

export type ScheduleResult = "saved" | "already_scheduled" | "not_in_draft" | "not_ready";

export const $addTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ release: Schema.Int, dates: Dates })))
  .handler(({ data: { release, dates }, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) =>
        editor.addTheme(context.admin, { release, ...dates }),
      ).pipe(
        Effect.as<ScheduleResult>("saved"),
        Effect.catchTags({
          AlreadyScheduled: () => Effect.succeed<ScheduleResult>("already_scheduled"),
          ThemeNotReady: () => Effect.succeed<ScheduleResult>("not_ready"),
        }),
      ),
    ),
  );

export const $moveTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.Int, dates: Dates })))
  .handler(({ data: { id, dates }, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) => editor.moveTheme(context.admin, id, dates)).pipe(
        Effect.as<ScheduleResult>("saved"),
        Effect.catchTags({
          AlreadyScheduled: () => Effect.succeed<ScheduleResult>("already_scheduled"),
          NotInDraft: () => Effect.succeed<ScheduleResult>("not_in_draft"),
        }),
      ),
    ),
  );

export const $removeTheme = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ id: Schema.Int })))
  .handler(({ data, context }) =>
    run(Effect.flatMap(ContentEditor, (editor) => editor.removeTheme(context.admin, data.id))),
  );

export const $saveProduct = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ product: ProductKey, terms: ProductTerms })))
  .handler(({ data: { product, terms }, context }) =>
    run(
      Effect.gen(function* () {
        const { products } = yield* GameTables;
        const original = products.find(
          ({ kind, code }) => kind === product.kind && code === product.code,
        );
        if (original === undefined) return yield* Effect.die("there is no such product");
        yield* (yield* ContentEditor).edit(context.admin, (draft) =>
          Effect.succeed(
            withTerms(draft, product, terms, { price: original.price, isOnSale: true }),
          ),
        );
      }),
    ),
  );

export const $saveFeaturedPacks = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(FeaturedPacks))
  .handler(({ data: featuredPacks, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) =>
        editor.edit(context.admin, (draft) => Effect.succeed({ ...draft, featuredPacks })),
      ),
    ),
  );

export const $saveSongRewards = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(SongRewards))
  .handler(({ data: songRewards, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) =>
        editor.edit(context.admin, (draft) => Effect.succeed({ ...draft, songRewards })),
      ),
    ),
  );

const Draft = Schema.Struct({ version: Schema.Int });

export type FinishResult = "done" | "draft_changed" | "theme_not_ready";

export const $publish = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Draft))
  .handler(({ data, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) => editor.publish(context.admin, data.version)).pipe(
        Effect.as<FinishResult>("done"),
        Effect.catchTags({
          DraftChanged: () => Effect.succeed<FinishResult>("draft_changed"),
          ThemeNotReady: () => Effect.succeed<FinishResult>("theme_not_ready"),
        }),
      ),
    ),
  );

export const $discardDraft = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Draft))
  .handler(({ data, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) => editor.discard(context.admin, data.version)).pipe(
        Effect.as<FinishResult>("done"),
        Effect.catchTag("DraftChanged", () => Effect.succeed<FinishResult>("draft_changed")),
      ),
    ),
  );
