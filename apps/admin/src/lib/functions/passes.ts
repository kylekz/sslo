import { Code, NumberText, runChange, runFind, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { StarPassLibrary } from "@/lib/server/starPassLibrary.server";
import { PicturePath, words } from "@/lib/server/words.server";
import { PERIOD } from "@sslo/content/events";
import { COUNT, PassMission } from "@sslo/content/missions";
import { StarPass } from "@sslo/content/passes";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

const Mission = Schema.Struct({
  code: Schema.NullOr(Schema.Int),
  title: words(60),
  text: words(300, COUNT),
  goal: PassMission.fields.goal,
  points: PassMission.fields.points,
  link: PassMission.fields.link,
});
const { levels, daily, weekly, levelPrice, premiumPrice } = StarPass.fields;

/** The rules for a pass that is published also hold for the draft, once its new missions have a number. */
const isComplete = Schema.is(Schema.Struct({ daily, weekly }));
const numbered = (missions: ReadonlyArray<typeof Mission.Type>) =>
  missions.map((mission) => ({ ...mission, code: mission.code ?? 0 }));

const Design = Schema.Struct({
  name: words(60),
  help: words(800, PERIOD),
  banner: PicturePath,
  preview: PicturePath,
  shopPicture: Schema.NullOr(PicturePath),
  levelPrice,
  premiumPrice,
  levels: levels.check(
    Schema.makeFilter((all) =>
      all.every(({ preview }) => preview === null || Schema.is(PicturePath)(preview)),
    ),
  ),
  daily: Schema.Array(Schema.Array(Mission)),
  weekly: Schema.Array(Schema.Array(Mission)),
}).check(
  Schema.makeFilter((design) =>
    isComplete({ daily: design.daily.map(numbered), weekly: design.weekly.map(numbered) }),
  ),
);

export const $fetchStarPass = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(StarPassLibrary, (library) => library.find(data.code))),
  );

export const $createStarPass = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Design))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(StarPassLibrary, (library) => library.create(context.admin, data))),
  );

export const $changeStarPass = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ code: Schema.Int, design: Design })))
  .handler(({ data: { code, design }, context }) =>
    runChange(
      Effect.flatMap(StarPassLibrary, (library) => library.change(context.admin, code, design)),
    ),
  );

export const $putPassShopPicture = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ code: NumberText, picture: Upload })),
    ),
  )
  .handler(({ data: { code, picture } }) =>
    run(Effect.flatMap(StarPassLibrary, (library) => library.putShopPicture(code, picture))),
  );

export const $deleteStarPass = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(StarPassLibrary, (library) => library.remove(context.admin, data.code)),
    ),
  );
