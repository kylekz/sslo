import { addressOf } from "@/lib/picture-address";
import type { Admin } from "@sslo/auth/AdminSessions";
import {
  type CollectingEvent,
  type EventRun,
  FIRST_NEW_EVENT,
  isRunOf,
} from "@sslo/content/events";
import { englishPath } from "@sslo/content/pictures";
import { Database } from "@sslo/database/Database";
import { collectingEvents } from "@sslo/database/schema";
import { asc, eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

/** Everything an admin writes about an event. */
export type EventDesign = Pick<
  CollectingEvent,
  "name" | "item" | "description" | "help" | "normalBox" | "premiumBox"
>;

/** New pictures, already in the size the game needs. */
export type EventPictures = {
  readonly itemPicture: Uint8Array;
  readonly background: Uint8Array;
  readonly banner: Uint8Array;
};

const PICTURE_KINDS = {
  itemPicture: "eventItem",
  background: "eventBackground",
  banner: "eventBanner",
} as const;

const columnsOf = ({ name, item, description, help, normalBox, premiumBox }: EventDesign) => ({
  name: name.english,
  koreanName: name.korean,
  item: item.english,
  koreanItem: item.korean,
  description: description.english,
  koreanDescription: description.korean,
  help: help.english,
  koreanHelp: help.korean,
  normalPrice: normalBox.price,
  normalContents: normalBox.contents,
  premiumPrice: premiumBox.price,
  premiumDiamonds: premiumBox.diamonds,
  premiumHours: premiumBox.hours,
  premiumPerDay: premiumBox.perDay,
  premiumContents: premiumBox.contents,
});

const designOf = (row: typeof collectingEvents.$inferSelect): EventDesign => ({
  name: { english: row.name, korean: row.koreanName },
  item: { english: row.item, korean: row.koreanItem },
  description: { english: row.description, korean: row.koreanDescription },
  help: { english: row.help, korean: row.koreanHelp },
  normalBox: { price: row.normalPrice, contents: row.normalContents },
  premiumBox: {
    price: row.premiumPrice,
    diamonds: row.premiumDiamonds,
    hours: row.premiumHours,
    perDay: row.premiumPerDay,
    contents: row.premiumContents,
  },
});

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  /** The runs that players may see: on the schedule, or in the live game until its removal is published. */
  const allRuns = Effect.gen(function* () {
    const { content: live } = yield* draft.live;
    const { content } = yield* draft.current;
    return [...content.events, ...live.events];
  });

  const isUsed = (runs: ReadonlyArray<EventRun>, code: number) =>
    runs.some((run) => isRunOf(run, { kind: "collecting", code }));

  const canDelete = (runs: ReadonlyArray<EventRun>, code: number) =>
    code >= FIRST_NEW_EVENT && !isUsed(runs, code);

  const picturesOf = ({
    itemPicture,
    background,
    banner,
  }: Pick<typeof collectingEvents.$inferSelect, keyof EventPictures>) => ({
    itemPicture: addressOf(itemPicture),
    background: addressOf(background),
    // Shows the one that players in English see
    banner: banner === null ? null : addressOf(englishPath(banner)),
  });

  const list = Effect.fn("EventLibrary.list")(function* () {
    const rows = yield* db.select().from(collectingEvents).orderBy(asc(collectingEvents.code));
    return rows
      .map((row) => ({
        kind: "collecting" as const,
        code: row.code,
        name: row.name,
        item: row.item,
        isOriginal: row.code < FIRST_NEW_EVENT,
        ...picturesOf(row),
      }))
      .toReversed();
  }, Effect.orDie);

  const find = Effect.fn("EventLibrary.find")(function* (code: number) {
    const [row] = yield* db.select().from(collectingEvents).where(eq(collectingEvents.code, code));
    if (row === undefined) return undefined;
    return {
      code,
      ...designOf(row),
      ...picturesOf(row),
      canDelete: canDelete(yield* allRuns, code),
    };
  }, Effect.orDie);

  const savePictures = (files: Partial<EventPictures>) =>
    Effect.map(
      Effect.forEach(["itemPicture", "background", "banner"] as const, (name) => {
        const file = files[name];
        return file === undefined
          ? Effect.succeed({})
          : Effect.map(pictures.save(PICTURE_KINDS[name], file), (path) => ({ [name]: path }));
      }),
      (saved): Partial<Record<keyof EventPictures, string>> => Object.assign({}, ...saved),
    );

  const create = Effect.fn("EventLibrary.create")(
    (admin: Admin, design: EventDesign, files: EventPictures) =>
      draft.change(
        Effect.gen(function* () {
          const code = yield* draft.nextCode(
            collectingEvents,
            collectingEvents.code,
            FIRST_NEW_EVENT,
          );
          yield* db
            .insert(collectingEvents)
            .values({
              code,
              ...columnsOf(design),
              itemPicture: yield* pictures.save("eventItem", files.itemPicture),
              background: yield* pictures.save("eventBackground", files.background),
              banner: yield* pictures.save("eventBanner", files.banner),
            })
            .pipe(Effect.orDie);
          yield* log.recordChange(admin, "event", "created", design.name.english);
          return code;
        }),
      ),
  );

  /** Pictures that are left out stay as they are. */
  const change = Effect.fn("EventLibrary.change")(
    (admin: Admin, code: number, design: EventDesign, files: Partial<EventPictures>) =>
      draft.change(
        Effect.gen(function* () {
          const [changed] = yield* db
            .update(collectingEvents)
            .set({ ...columnsOf(design), ...(yield* savePictures(files)) })
            .where(eq(collectingEvents.code, code))
            .returning({ code: collectingEvents.code })
            .pipe(Effect.orDie);
          if (changed === undefined) return yield* Effect.die("there is no such event");
          yield* log.recordChange(admin, "event", "changed", design.name.english);
        }),
      ),
  );

  const remove = Effect.fn("EventLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        if (!canDelete(yield* allRuns, code))
          return yield* new Refused({ reason: "event_is_used" });
        const [removed] = yield* db
          .delete(collectingEvents)
          .where(eq(collectingEvents.code, code))
          .returning({ name: collectingEvents.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* log.recordChange(admin, "event", "deleted", removed.name);
      }),
    ),
  );

  return { list, find, create, change, remove };
});

type Library = Effect.Success<typeof make>;
export type CollectingSummary = Effect.Success<ReturnType<Library["list"]>>[number];
export type EventDetails = NonNullable<Effect.Success<ReturnType<Library["find"]>>>;

/** The collecting events, which can go on the schedule like those with missions. */
export class EventLibrary extends Context.Service<EventLibrary, Library>()(
  "@sslo/admin/EventLibrary",
) {
  static readonly layer = Layer.effect(EventLibrary, make);
}
