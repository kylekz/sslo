import type { Admin } from "@sslo/auth/AdminSessions";
import type { NewsBanner } from "@sslo/content/news";
import { Database } from "@sslo/database/Database";
import { news } from "@sslo/database/schema";
import { asc, eq, min } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Pictures } from "./pictures.server";
import { Refused } from "./refused.server";
import type { Status } from "./themeLibrary.server";

export type NewsDesign = Omit<NewsBanner, "code">;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  /** The banners in the draft, in the order that the lobby shows them. */
  const list = Effect.fn("NewsLibrary.list")(function* () {
    const { live, draft: catalog, next } = yield* draft.catalogs;
    const codesOf = (banners: ReadonlyArray<NewsBanner>) =>
      new Set(banners.map(({ code }) => code));
    const [isLive, isComing] = [codesOf(live.news), codesOf(next.catalog.news)];
    return catalog.news.map((banner) => {
      const status: Status = isLive.has(banner.code)
        ? "live"
        : isComing.has(banner.code)
          ? "released"
          : "draft";
      return { ...banner, status };
    });
  });

  /** Changes a banner that is there, or adds one, which comes first. */
  const save = Effect.fn("NewsLibrary.save")(
    (admin: Admin, code: number | null, { times, ...design }: NewsDesign) =>
      draft.change(
        Effect.gen(function* () {
          for (const picture of [design.picture, design.eventPicture])
            if (picture !== null && !(yield* pictures.exists(picture)))
              return yield* new Refused({ reason: "unusable_picture" });
          const { startsAt, endsAt } =
            times.kind === "dates" ? times : { startsAt: null, endsAt: null };
          const columns = { ...design, startsAt, endsAt };
          if (code === null) {
            const [first] = yield* db.select({ position: min(news.position) }).from(news);
            yield* db.insert(news).values({ position: (first?.position ?? 1) - 1, ...columns });
          } else yield* db.update(news).set(columns).where(eq(news.code, code));
          yield* log.recordChange(
            admin,
            "news",
            code === null ? "created" : "changed",
            design.name,
          );
        }).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die)),
      ),
  );

  /** Moves a banner one place up or down. */
  const move = Effect.fn("NewsLibrary.move")((admin: Admin, code: number, by: -1 | 1) =>
    draft.change(
      Effect.gen(function* () {
        const all = yield* db.select().from(news).orderBy(asc(news.position), asc(news.code));
        const from = all.findIndex((banner) => banner.code === code);
        const banner = all[from];
        if (banner === undefined || from + by < 0) return;
        const moved = all.toSpliced(from, 1).toSpliced(from + by, 0, banner);
        for (const [position, { code: other }] of moved.entries())
          yield* db.update(news).set({ position }).where(eq(news.code, other));
        yield* log.recordChange(admin, "news", "changed", banner.name);
      }).pipe(Effect.orDie),
    ),
  );

  const remove = Effect.fn("NewsLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const [removed] = yield* db
          .delete(news)
          .where(eq(news.code, code))
          .returning({ name: news.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, "news", "deleted", removed.name);
      }),
    ),
  );

  return { list, save, move, remove };
});

/** The banners in the lobby. */
export class NewsLibrary extends Context.Service<NewsLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/NewsLibrary",
) {
  static readonly layer = Layer.effect(NewsLibrary, make);
}

export type NewsItem = Effect.Success<ReturnType<NewsLibrary["Service"]["list"]>>[number];
