import type { Admin } from "@sslo/auth/AdminSessions";
import {
  type CardEdges,
  FIRST_NEW_EDGES,
  GRADE_LETTERS,
  type GradeLetter,
  themesIn,
} from "@sslo/content/catalog";
import { edgePath } from "@sslo/content/pictures";
import { Database } from "@sslo/database/Database";
import { cardEdges, themes } from "@sslo/database/schema";
import { eq, max } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { addressOf, type EdgePictures, Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

const COLUMNS = {
  C: "gradeC",
  B: "gradeB",
  A: "gradeA",
  S: "gradeS",
  R: "gradeR",
} as const satisfies Record<GradeLetter, keyof typeof cardEdges.$inferSelect>;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  /** The panel shows the largest size, which has room for things that stick out of the card. */
  const picturesOf = (edges: CardEdges) =>
    GRADE_LETTERS.map((grade) => ({
      grade,
      picture: addressOf(edgePath(edges.pictures[grade], "Large")),
    }));

  const list = Effect.fn("EdgeLibrary.list")(function* () {
    const { live, draft: catalog } = yield* draft.catalogs;
    const isLive = new Set(live.edges.map(({ code }) => code));
    const themesByEdges = Map.groupBy(themesIn(catalog), ({ edges }) => edges);
    return catalog.edges
      .map((edges) => ({
        code: edges.code,
        name: edges.name,
        pictures: picturesOf(edges),
        themes: (themesByEdges.get(edges.code) ?? []).map(({ code, name }) => ({ code, name })),
        isLive: isLive.has(edges.code),
      }))
      .toReversed();
  });

  const create = Effect.fn("EdgeLibrary.create")(
    (admin: Admin, name: string, uploads: Readonly<Record<GradeLetter, EdgePictures>>) =>
      draft.change(
        Effect.gen(function* () {
          const [last] = yield* db
            .select({ code: max(cardEdges.code) })
            .from(cardEdges)
            .pipe(Effect.orDie);
          const code = Math.max((last?.code ?? 0) + 1, FIRST_NEW_EDGES);
          yield* db
            .insert(cardEdges)
            .values({
              code,
              name,
              gradeC: yield* pictures.saveEdge(uploads.C),
              gradeB: yield* pictures.saveEdge(uploads.B),
              gradeA: yield* pictures.saveEdge(uploads.A),
              gradeS: yield* pictures.saveEdge(uploads.S),
              gradeR: yield* pictures.saveEdge(uploads.R),
            })
            .pipe(Effect.orDie);
          yield* log.record(admin, {
            kind: "catalog_changed",
            subject: "card_edges",
            change: "created",
            name,
          });
          return code;
        }),
      ),
  );

  const putGrade = Effect.fn("EdgeLibrary.putGrade")(
    (admin: Admin, code: number, grade: GradeLetter, upload: EdgePictures) =>
      draft.change(
        Effect.gen(function* () {
          const [changed] = yield* db
            .update(cardEdges)
            .set({ [COLUMNS[grade]]: yield* pictures.saveEdge(upload) })
            .where(eq(cardEdges.code, code))
            .returning({ name: cardEdges.name })
            .pipe(Effect.orDie);
          if (changed === undefined) return yield* Effect.die("there are no such edges");
          yield* log.record(admin, {
            kind: "catalog_changed",
            subject: "card_edges",
            change: "changed",
            name: changed.name,
          });
        }),
      ),
  );

  const remove = Effect.fn("EdgeLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { catalog } = yield* draft.live;
        const uses = yield* db.$count(themes, eq(themes.edgesCode, code)).pipe(Effect.orDie);
        // A theme that players have can still use them until the next publication
        if (uses > 0 || catalog.edges.some((edges) => edges.code === code))
          return yield* new Refused({ reason: "edges_are_used" });
        const [removed] = yield* db
          .delete(cardEdges)
          .where(eq(cardEdges.code, code))
          .returning({ name: cardEdges.name })
          .pipe(Effect.orDie);
        if (removed === undefined) return;
        yield* log.record(admin, {
          kind: "catalog_changed",
          subject: "card_edges",
          change: "deleted",
          name: removed.name,
        });
      }),
    ),
  );

  return { list, create, putGrade, remove };
});

export type EdgesDetails = Effect.Success<ReturnType<Effect.Success<typeof make>["list"]>>[number];

/** The borders of cards, which also show the grade. */
export class EdgeLibrary extends Context.Service<EdgeLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/EdgeLibrary",
) {
  static readonly layer = Layer.effect(EdgeLibrary, make);
}
