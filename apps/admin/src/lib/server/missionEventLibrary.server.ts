import { englishAddressOf } from "@/lib/picture-address";
import type { Admin } from "@sslo/auth/AdminSessions";
import { FIRST_NEW_EVENT, isRunOf } from "@sslo/content/events";
import {
  type EventMission,
  type MissionEvent,
  missionsIn,
  type MissionTab,
} from "@sslo/content/missions";
import { englishPath } from "@sslo/content/pictures";
import { missionEventsOf } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import { eventMissions, missionEvents, missionTabs } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

/** A mission in the form. A new one gets its number when it is saved. */
export type MissionDesign = Omit<EventMission, "code"> & { readonly code: number | null };

/** Everything an admin decides about an event with missions. Its pictures are uploaded already. */
export type MissionEventDesign = Omit<MissionEvent, "kind" | "code" | "tabs"> & {
  readonly tabs: ReadonlyArray<
    Omit<MissionTab, "missions"> & { readonly missions: ReadonlyArray<MissionDesign> }
  >;
};

/** The pictures of an event with missions, with the ones that the game adds its language to. */
const picturesOf = ({ banner, footer, backdrop, tabs }: MissionEventDesign) => [
  ...[banner, footer, backdrop].map(englishPath),
  ...tabs.map(({ background }) => background),
];

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  const read = Effect.fnUntraced(function* (code: number | undefined) {
    const events = yield* db
      .select()
      .from(missionEvents)
      .where(code === undefined ? undefined : eq(missionEvents.code, code))
      .orderBy(asc(missionEvents.code));
    const tabs = yield* db
      .select()
      .from(missionTabs)
      .where(code === undefined ? undefined : eq(missionTabs.eventCode, code))
      .orderBy(asc(missionTabs.position));
    const missions = yield* db
      .select()
      .from(eventMissions)
      .where(code === undefined ? undefined : eq(eventMissions.eventCode, code))
      .orderBy(asc(eventMissions.position));
    return missionEventsOf({ events, tabs, missions });
  }, Effect.orDie);

  /** Whether players may see it: on the schedule, or in the live game until its removal is published. */
  const isUsed = Effect.fnUntraced(function* (code: number) {
    const { content: live } = yield* draft.live;
    const { content } = yield* draft.current;
    return [...content.events, ...live.events].some((run) =>
      isRunOf(run, { kind: "missions", code }),
    );
  });

  const canDelete = (code: number) =>
    code < FIRST_NEW_EVENT ? Effect.succeed(false) : Effect.map(isUsed(code), (used) => !used);

  const list = Effect.fn("MissionEventLibrary.list")(function* () {
    return (yield* read(undefined))
      .map((event) => ({
        kind: event.kind,
        code: event.code,
        name: event.name.english,
        isOriginal: event.code < FIRST_NEW_EVENT,
        banner: englishAddressOf(event.banner),
        missions: missionsIn(event).length,
        /** The themes whose cards it asks for. Players can only get limited ones while they are on sale. */
        themes: [
          ...new Set(
            missionsIn(event).flatMap(({ mission: { goal } }) =>
              goal.kind === "cards" && goal.cards.kind === "theme" ? [goal.cards.theme] : [],
            ),
          ),
        ],
      }))
      .toReversed();
  });

  const find = Effect.fn("MissionEventLibrary.find")(function* (code: number) {
    const [event] = yield* read(code);
    return event && { ...event, canDelete: yield* canDelete(code) };
  });

  const checkPictures = Effect.fnUntraced(function* (design: MissionEventDesign) {
    const found = yield* Effect.forEach(picturesOf(design), pictures.exists);
    if (found.includes(false)) return yield* new Refused({ reason: "unusable_picture" });
  });

  /** Writes the tabs and missions again. Missions that stay keep their numbers, which players' progress belongs to. */
  const saveTabs = Effect.fnUntraced(function* (
    code: number,
    tabs: MissionEventDesign["tabs"],
    known: ReadonlySet<number>,
  ) {
    yield* db.delete(missionTabs).where(eq(missionTabs.eventCode, code));
    yield* db.insert(missionTabs).values(
      tabs.map(({ title, description, background }, index) => ({
        eventCode: code,
        position: index + 1,
        title: title.english,
        koreanTitle: title.korean,
        description: description.english,
        koreanDescription: description.korean,
        background,
      })),
    );
    yield* db.insert(eventMissions).values(
      tabs.flatMap(({ missions }, tab) =>
        missions.map((mission, position) => ({
          code: mission.code !== null && known.has(mission.code) ? mission.code : undefined,
          eventCode: code,
          tab: tab + 1,
          position: position + 1,
          title: mission.title.english,
          koreanTitle: mission.title.korean,
          text: mission.text.english,
          koreanText: mission.text.korean,
          goal: mission.goal,
          reward: mission.reward,
          link: mission.link,
        })),
      ),
    );
  }, Effect.orDie);

  const columnsOf = ({
    name,
    help,
    banner,
    footer,
    backdrop,
    footerTitle,
  }: MissionEventDesign) => ({
    name: name.english,
    koreanName: name.korean,
    help: help.english,
    koreanHelp: help.korean,
    banner,
    footer,
    backdrop,
    footerTitle: footerTitle.english,
    koreanFooterTitle: footerTitle.korean,
  });

  const create = Effect.fn("MissionEventLibrary.create")(
    (admin: Admin, design: MissionEventDesign) =>
      draft.change(
        Effect.gen(function* () {
          yield* checkPictures(design);
          const code = yield* draft.nextCode(missionEvents, missionEvents.code, FIRST_NEW_EVENT);
          yield* db
            .insert(missionEvents)
            .values({ code, ...columnsOf(design) })
            .pipe(Effect.orDie);
          // One that is made from another event has missions of its own
          yield* saveTabs(code, design.tabs, new Set());
          yield* log.recordChange(admin, "event", "created", design.name.english);
          return code;
        }),
      ),
  );

  const change = Effect.fn("MissionEventLibrary.change")(
    (admin: Admin, code: number, design: MissionEventDesign) =>
      draft.change(
        Effect.gen(function* () {
          yield* checkPictures(design);
          const [before] = yield* read(code);
          if (before === undefined) return yield* Effect.die("there is no such event");
          yield* db
            .update(missionEvents)
            .set(columnsOf(design))
            .where(eq(missionEvents.code, code))
            .pipe(Effect.orDie);
          const known = new Set(missionsIn(before).map(({ mission }) => mission.code));
          yield* saveTabs(code, design.tabs, known);
          yield* log.recordChange(admin, "event", "changed", design.name.english);
        }),
      ),
  );

  const remove = Effect.fn("MissionEventLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        if (!(yield* canDelete(code))) return yield* new Refused({ reason: "event_is_used" });
        const [removed] = yield* db
          .delete(missionEvents)
          .where(eq(missionEvents.code, code))
          .returning({ name: missionEvents.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, "event", "deleted", removed.name);
      }),
    ),
  );

  return { list, find, create, change, remove };
});

type Library = Effect.Success<typeof make>;
export type MissionEventSummary = Effect.Success<ReturnType<Library["list"]>>[number];
export type MissionEventDetails = NonNullable<Effect.Success<ReturnType<Library["find"]>>>;

/** The events with missions. */
export class MissionEventLibrary extends Context.Service<MissionEventLibrary, Library>()(
  "@sslo/admin/MissionEventLibrary",
) {
  static readonly layer = Layer.effect(MissionEventLibrary, make);
}
