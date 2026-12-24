import { englishAddressOf } from "@/lib/picture-address";
import type { Admin } from "@sslo/auth/AdminSessions";
import { FIRST_NEW_EVENT, isRunOf } from "@sslo/content/events";
import type { PassMission } from "@sslo/content/missions";
import { passMissions as missionsOf, type StarPass } from "@sslo/content/passes";
import { englishPath } from "@sslo/content/pictures";
import { starPassesOf } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { passLevels, passMissions, starPasses } from "@sslo/database/schema";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

/** A mission in the form. A new one gets its number when it is saved. */
export type PassMissionDesign = Omit<PassMission, "code"> & { readonly code: number | null };

/** Everything an admin decides about a star pass. Its pictures are uploaded already. */
export type StarPassDesign = Omit<StarPass, "kind" | "code" | "daily" | "weekly"> & {
  readonly daily: ReadonlyArray<ReadonlyArray<PassMissionDesign>>;
  readonly weekly: ReadonlyArray<ReadonlyArray<PassMissionDesign>>;
};

/** The pictures of a pass, with the ones that the game adds its language to. */
const picturesOf = ({ banner, preview, shopPicture, levels }: StarPassDesign) => [
  ...[banner, preview, ...levels.flatMap((level) => level.preview ?? [])].map(englishPath),
  ...(shopPicture === null ? [] : [shopPicture]),
];

const onlyPoints = (all: ReadonlyArray<ReadonlyArray<{ readonly points: number }>>) =>
  all.map((some) => some.map(({ points }) => ({ points })));

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  const read = Effect.fnUntraced(function* (code: number | undefined) {
    const passes = yield* db
      .select()
      .from(starPasses)
      .where(code === undefined ? undefined : eq(starPasses.code, code))
      .orderBy(asc(starPasses.code));
    const levels = yield* db
      .select()
      .from(passLevels)
      .where(code === undefined ? undefined : eq(passLevels.passCode, code))
      .orderBy(asc(passLevels.level));
    const missions = yield* db
      .select()
      .from(passMissions)
      .where(code === undefined ? undefined : eq(passMissions.passCode, code))
      .orderBy(asc(passMissions.position));
    return starPassesOf({ passes, levels, missions });
  }, Effect.orDie);

  /** Whether players may see it: on the schedule, or in the live game until its removal is published. */
  const isUsed = Effect.fnUntraced(function* (code: number) {
    const { content: live } = yield* draft.live;
    const { content } = yield* draft.current;
    return [...content.events, ...live.events].some((run) =>
      isRunOf(run, { kind: "star_pass", code }),
    );
  });

  const canDelete = (code: number) =>
    code < FIRST_NEW_EVENT ? Effect.succeed(false) : Effect.map(isUsed(code), (used) => !used);

  const list = Effect.fn("StarPassLibrary.list")(function* () {
    return (yield* read(undefined))
      .map((pass) => ({
        kind: pass.kind,
        code: pass.code,
        name: pass.name.english,
        isOriginal: pass.code < FIRST_NEW_EVENT,
        banner: englishAddressOf(pass.banner),
        missions: missionsOf(pass).length,
        /** Tells whether a run is long enough for the last level. */
        points: {
          levels: pass.levels.map(({ points }) => ({ points })),
          daily: onlyPoints(pass.daily),
          weekly: onlyPoints(pass.weekly),
        },
        /** The best reward, to draw the picture for the shop from. Null if there is one already. */
        shopPictureFrom: pass.shopPicture === null ? englishAddressOf(pass.preview) : null,
        /** The themes whose cards it asks for. Players can only get limited ones while they are on sale. */
        themes: [
          ...new Set(
            missionsOf(pass).flatMap(({ mission: { goal } }) =>
              goal.kind === "cards" && goal.cards.kind === "theme" ? [goal.cards.theme] : [],
            ),
          ),
        ],
      }))
      .toReversed();
  });

  const find = Effect.fn("StarPassLibrary.find")(function* (code: number) {
    const [pass] = yield* read(code);
    return pass && { ...pass, canDelete: yield* canDelete(code) };
  });

  const checkPictures = Effect.fnUntraced(function* (design: StarPassDesign) {
    const found = yield* Effect.forEach(new Set(picturesOf(design)), pictures.exists);
    if (found.includes(false)) return yield* new Refused({ reason: "unusable_picture" });
  });

  /** Writes the levels and missions again. Missions that stay keep their numbers, which players' progress belongs to. */
  const saveContents = Effect.fnUntraced(function* (
    passCode: number,
    { levels, daily, weekly }: StarPassDesign,
    known: ReadonlySet<number>,
  ) {
    yield* db.delete(passLevels).where(eq(passLevels.passCode, passCode));
    yield* db
      .insert(passLevels)
      .values(levels.map((level, index) => ({ passCode, level: index + 1, ...level })));
    yield* db.delete(passMissions).where(eq(passMissions.passCode, passCode));
    const rowsOf = (
      missions: ReadonlyArray<PassMissionDesign>,
      time: Pick<typeof passMissions.$inferInsert, "weekday" | "week">,
    ) =>
      missions.map(({ code, title, text, goal, points, link }, index) => ({
        code: code !== null && known.has(code) ? code : undefined,
        passCode,
        ...time,
        position: index + 1,
        title: title.english,
        koreanTitle: title.korean,
        text: text.english,
        koreanText: text.korean,
        goal,
        points,
        link,
      }));
    yield* db
      .insert(passMissions)
      .values([
        ...daily.flatMap((missions, weekday) => rowsOf(missions, { weekday })),
        ...weekly.flatMap((missions, index) => rowsOf(missions, { week: index + 1 })),
      ]);
  }, Effect.orDie);

  const columnsOf = ({
    name,
    help,
    banner,
    preview,
    shopPicture,
    levelPrice,
    premiumPrice,
  }: StarPassDesign) => ({
    name: name.english,
    koreanName: name.korean,
    help: help.english,
    koreanHelp: help.korean,
    banner,
    preview,
    shopPicture,
    levelPrice,
    premiumPrice,
  });

  const create = Effect.fn("StarPassLibrary.create")((admin: Admin, design: StarPassDesign) =>
    draft.change(
      Effect.gen(function* () {
        yield* checkPictures(design);
        const code = yield* draft.nextCode(starPasses, starPasses.code, FIRST_NEW_EVENT);
        yield* db
          .insert(starPasses)
          .values({ code, ...columnsOf(design) })
          .pipe(Effect.orDie);
        // One that is made from another pass has missions of its own
        yield* saveContents(code, design, new Set());
        yield* log.recordChange(admin, "event", "created", design.name.english);
        return code;
      }),
    ),
  );

  const change = Effect.fn("StarPassLibrary.change")(
    (admin: Admin, code: number, design: StarPassDesign) =>
      draft.change(
        Effect.gen(function* () {
          yield* checkPictures(design);
          const [before] = yield* read(code);
          if (before === undefined) return yield* Effect.die("there is no such star pass");
          yield* db
            .update(starPasses)
            .set(columnsOf(design))
            .where(eq(starPasses.code, code))
            .pipe(Effect.orDie);
          const known = new Set(missionsOf(before).map(({ mission }) => mission.code));
          yield* saveContents(code, design, known);
          yield* log.recordChange(admin, "event", "changed", design.name.english);
        }),
      ),
  );

  /** Keeps the picture that the browser drew for the shop, unless somebody has added one meanwhile. */
  const putShopPicture = Effect.fn("StarPassLibrary.putShopPicture")(function* (
    code: number,
    png: Uint8Array,
  ) {
    const shopPicture = yield* pictures.save("shopPack", png);
    yield* db
      .update(starPasses)
      .set({ shopPicture })
      .where(and(eq(starPasses.code, code), isNull(starPasses.shopPicture)))
      .pipe(Effect.orDie);
  });

  const remove = Effect.fn("StarPassLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        if (!(yield* canDelete(code))) return yield* new Refused({ reason: "event_is_used" });
        const [removed] = yield* db
          .delete(starPasses)
          .where(eq(starPasses.code, code))
          .returning({ name: starPasses.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, "event", "deleted", removed.name);
      }),
    ),
  );

  return { list, find, create, change, putShopPicture, remove };
});

/** The star passes, with their levels and missions. */
export class StarPassLibrary extends Context.Service<
  StarPassLibrary,
  Effect.Success<typeof make>
>()("@sslo/admin/StarPassLibrary") {
  static readonly layer = Layer.effect(StarPassLibrary, make);
}
