import { ContentEditor } from "@/lib/server/contentEditor.server";
import { Draft } from "@/lib/server/draft.server";
import { Code, gameText, runChange, runFind, Upload } from "@/lib/server/forms.server";
import { GameTables } from "@/lib/server/gameTables.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { MissionEventLibrary } from "@/lib/server/missionEventLibrary.server";
import { MissionLibrary } from "@/lib/server/missionLibrary.server";
import { Pictures } from "@/lib/server/pictures.server";
import { run } from "@/lib/server/runtime.server";
import { memberNames } from "@sslo/content/catalog";
import { PERIOD } from "@sslo/content/events";
import {
  COUNT,
  DailyMission,
  EventGoal,
  MissionLink,
  MissionPool,
  MOST_MISSIONS,
  MOST_TABS,
  TODAYS_GROUP,
  TODAYS_SONG,
  WeeklyMission,
} from "@sslo/content/missions";
import { Prize } from "@sslo/content/prizes";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

/** Everything that a mission can be about: what players will have after the next publication. */
export const $fetchMissionOptions = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() =>
    run(
      Effect.gen(function* () {
        const { catalog } = (yield* (yield* Draft).catalogs).next;
        const { backgrounds, profileSets } = yield* GameTables;
        const artists = new Map(catalog.artists.map((artist) => [artist.code, artist]));
        const groups = catalog.groups.map((group) => {
          const names = memberNames(group, artists);
          return {
            code: group.code,
            name: group.name,
            members: group.members.map(({ code }) => ({
              code,
              name: names.get(code) ?? "Unknown",
            })),
          };
        });
        const themes = catalog.releases.flatMap(({ id, isLimited, themes: all }) =>
          all.map(({ code, name, group, cards }) => ({
            code,
            name,
            group,
            isLimited,
            release: id,
            members: [...new Set(cards.map(({ member }) => member))],
          })),
        );
        return {
          songs: catalog.songs
            .filter(({ isHidden }) => !isHidden)
            .map(({ code, name, group }) => ({ code, name, group })),
          groups,
          themes,
          artists: catalog.artists.map(({ code, name }) => ({ code, name })),
          backgrounds,
          profileSets,
        };
      }),
    ),
  );

/** The game would show other words in braces as they are, or stop at them. */
const words = (maximum: number, ...placeholders: ReadonlyArray<string>) => {
  const text = gameText(maximum).check(
    Schema.isNonEmpty(),
    Schema.makeFilter((value) => {
      const rest = placeholders.reduce((left, name) => left.replaceAll(name, ""), value);
      return !/[{}]/.test(rest);
    }),
  );
  return Schema.Struct({ english: text, korean: Schema.NullOr(text) });
};

const PicturePath = Schema.String.check(Schema.isPattern(/^\/[^?#]+\.png$/i));

const EventDesign = Schema.Struct({
  name: words(60),
  help: words(800, PERIOD),
  banner: PicturePath,
  footer: PicturePath,
  backdrop: PicturePath,
  footerTitle: words(30),
  tabs: Schema.Array(
    Schema.Struct({
      title: words(30),
      description: words(200, PERIOD),
      background: PicturePath,
      missions: Schema.Array(
        Schema.Struct({
          code: Schema.NullOr(Schema.Int),
          title: words(60),
          text: words(300, COUNT),
          goal: EventGoal,
          reward: Prize,
          link: Schema.NullOr(MissionLink),
        }),
      ).check(Schema.isMinLength(1)),
    }),
  ).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MOST_TABS),
    Schema.makeFilter((tabs) => tabs.flatMap(({ missions }) => missions).length <= MOST_MISSIONS),
  ),
});

export const $fetchMissionEvent = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(MissionEventLibrary, (library) => library.find(data.code))),
  );

export const $createMissionEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(EventDesign))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(MissionEventLibrary, (library) => library.create(context.admin, data)),
    ),
  );

export const $changeMissionEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.Int, design: EventDesign })))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(MissionEventLibrary, (library) => library.change(context.admin, code, design)),
    ),
  );

export const $deleteMissionEvent = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(MissionEventLibrary, (library) => library.remove(context.admin, data.code)),
    ),
  );

/** Keeps a picture for an event, before the event itself is saved. Returns its path. */
export const $uploadEventPicture = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          kind: Schema.Literals(["eventBanner", "eventBackdrop", "eventTab"]),
          file: Upload,
        }),
      ),
    ),
  )
  .handler(({ data: { kind, file } }) =>
    run(
      Effect.flatMap(Pictures, (pictures) => pictures.save(kind, file)).pipe(
        Effect.catchTag("Refused", () => Effect.succeed(null)),
      ),
    ),
  );

const REGULAR = {
  title: words(60),
  text: words(300, COUNT, TODAYS_GROUP, TODAYS_SONG),
  reward: Prize,
  link: Schema.NullOr(MissionLink),
  use: Schema.Literals(["always", "pool", "never"]),
};
const RegularDesign = Schema.Union([
  Schema.Struct({
    ...REGULAR,
    period: DailyMission.fields.period,
    goal: DailyMission.fields.goal,
  }),
  Schema.Struct({
    ...REGULAR,
    period: WeeklyMission.fields.period,
    goal: WeeklyMission.fields.goal,
  }),
]);

export const $fetchMissions = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(MissionLibrary, (library) => library.list())));

export const $createMission = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(RegularDesign))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(MissionLibrary, (library) => library.create(context.admin, data))),
  );

export const $changeMission = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.Int, design: RegularDesign })))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(MissionLibrary, (library) => library.change(context.admin, code, design)),
    ),
  );

export const $deleteMission = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(MissionLibrary, (library) => library.remove(context.admin, data.code)),
    ),
  );

export const $saveMissionPool = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(MissionPool))
  .handler(({ data: missionPool, context }) =>
    run(
      Effect.flatMap(ContentEditor, (editor) =>
        editor.edit(context.admin, (draft) => Effect.succeed({ ...draft, missionPool })),
      ),
    ),
  );
