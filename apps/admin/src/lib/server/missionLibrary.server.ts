import type { Admin } from "@sslo/auth/AdminSessions";
import { FIRST_NEW_MISSION, type RegularMission } from "@sslo/content/missions";
import { Database } from "@sslo/database/Database";
import { regularMissions } from "@sslo/database/schema";
import { asc, eq, max } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Refused } from "./refused.server";

type WithoutCode<Mission> = Mission extends unknown ? Omit<Mission, "code" | "use"> : never;

/** Everything an admin decides about a daily or weekly mission. */
export type RegularMissionDesign = WithoutCode<RegularMission> & {
  /** `never` keeps it in the panel, but out of the game. */
  readonly use: RegularMission["use"] | "never";
};

const columnsOf = ({ title, text, period, use, goal, reward, link }: RegularMissionDesign) => ({
  period,
  use,
  title: title.english,
  koreanTitle: title.korean,
  text: text.english,
  koreanText: text.korean,
  goal,
  reward,
  link,
});

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const log = yield* ActivityLog;

  /** Players may have progress in what is live, and the game knows it by its number. */
  const isLive = (code: number) =>
    Effect.map(draft.live, ({ catalog }) =>
      catalog.missions.some((mission) => mission.code === code),
    );

  const list = Effect.fn("MissionLibrary.list")(function* () {
    const rows = yield* db
      .select()
      .from(regularMissions)
      .orderBy(asc(regularMissions.period), asc(regularMissions.position));
    const live = new Set((yield* draft.live).catalog.missions.map(({ code }) => code));
    return rows.map(({ title, koreanTitle, text, koreanText, position: _, ...row }) => ({
      ...row,
      title: { english: title, korean: koreanTitle },
      text: { english: text, korean: koreanText },
      canDelete: row.code >= FIRST_NEW_MISSION && !live.has(row.code),
    }));
  }, Effect.orDie);

  const create = Effect.fn("MissionLibrary.create")((admin: Admin, design: RegularMissionDesign) =>
    draft.change(
      Effect.gen(function* () {
        const [last] = yield* db
          .select({ position: max(regularMissions.position) })
          .from(regularMissions)
          .pipe(Effect.orDie);
        const [created] = yield* db
          .insert(regularMissions)
          .values({ position: (last?.position ?? 0) + 1, ...columnsOf(design) })
          .returning({ code: regularMissions.code })
          .pipe(Effect.orDie);
        yield* log.recordChange(admin, "mission", "created", design.text.english);
        return created?.code ?? (yield* Effect.die("insert returned nothing"));
      }),
    ),
  );

  const change = Effect.fn("MissionLibrary.change")(
    (admin: Admin, code: number, design: RegularMissionDesign) =>
      draft.change(
        Effect.gen(function* () {
          const [changed] = yield* db
            .update(regularMissions)
            .set(columnsOf(design))
            .where(eq(regularMissions.code, code))
            .returning({ code: regularMissions.code })
            .pipe(Effect.orDie);
          if (changed === undefined) return yield* Effect.die("there is no such mission");
          yield* log.recordChange(admin, "mission", "changed", design.text.english);
        }),
      ),
  );

  const remove = Effect.fn("MissionLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        if (code < FIRST_NEW_MISSION || (yield* isLive(code)))
          return yield* new Refused({ reason: "is_live" });
        const [removed] = yield* db
          .delete(regularMissions)
          .where(eq(regularMissions.code, code))
          .returning({ text: regularMissions.text })
          .pipe(Effect.orDie);
        if (removed !== undefined)
          yield* log.recordChange(admin, "mission", "deleted", removed.text);
      }),
    ),
  );

  return { list, create, change, remove };
});

type Library = Effect.Success<typeof make>;
export type RegularMissionDetails = Effect.Success<ReturnType<Library["list"]>>[number];

/** The daily and weekly missions. */
export class MissionLibrary extends Context.Service<MissionLibrary, Library>()(
  "@sslo/admin/MissionLibrary",
) {
  static readonly layer = Layer.effect(MissionLibrary, make);
}
