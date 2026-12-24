import { bytesOf, Code, NumberText, runChange, Upload } from "@/lib/server/forms.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { SongLibrary } from "@/lib/server/songLibrary.server";
import { GENRES } from "@sslo/content/catalog";
import { KoreanDay } from "@sslo/content/koreanDays";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchSongs = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(SongLibrary, (library) => library.list())));

export const $fetchSong = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(async ({ data }) => {
    const song = await run(Effect.flatMap(SongLibrary, (library) => library.find(data.code)));
    if (song === undefined) throw notFound();
    return song;
  });

const between = (minimum: number, maximum: number) =>
  NumberText.check(Schema.isBetween({ minimum, maximum }));

const Facts = {
  /** Longer than other names, because some titles are. The game reads angle brackets as formatting. */
  name: Schema.Trimmed.check(
    Schema.isNonEmpty(),
    Schema.isMaxLength(60),
    Schema.isPattern(/^[^<>]*$/),
  ),
  trackNumber: between(1, 99),
  releasedOn: KoreanDay,
  genre: between(0, GENRES.length - 1),
};

const Charts = { easy: Upload, normal: Upload, hard: Upload };
const Recording = { audio: Upload, preview: Upload, ...Charts };

const chartsOf = async ({ easy, normal, hard }: { [K in keyof typeof Charts]: File }) => ({
  easy: await bytesOf(easy),
  normal: await bytesOf(normal),
  hard: await bytesOf(hard),
});

const recordingOf = async (files: { [K in keyof typeof Recording]: File }) => ({
  audio: await bytesOf(files.audio),
  preview: await bytesOf(files.preview),
  ...(await chartsOf(files)),
});

export const $createSong = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Facts, group: NumberText, ...Recording })),
    ),
  )
  .handler(async ({ data, context }) => {
    const { name, trackNumber, releasedOn, genre, group } = data;
    const upload = await recordingOf(data);
    return runChange(
      Effect.flatMap(SongLibrary, (library) =>
        library.create(context.admin, { name, trackNumber, releasedOn, genre }, group, upload),
      ),
    );
  });

export const $changeSong = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.fromFormData(Schema.Struct({ code: NumberText, ...Facts }))),
  )
  .handler(({ data: { code, ...facts }, context }) =>
    runChange(
      Effect.flatMap(SongLibrary, (library) => library.changeFacts(context.admin, code, facts)),
    ),
  );

export const $putRecording = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ code: NumberText, ...Recording })),
    ),
  )
  .handler(async ({ data, context }) => {
    const upload = await recordingOf(data);
    return runChange(
      Effect.flatMap(SongLibrary, (library) =>
        library.putRecording(context.admin, data.code, upload),
      ),
    );
  });

export const $putCharts = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(Schema.fromFormData(Schema.Struct({ code: NumberText, ...Charts }))),
  )
  .handler(async ({ data, context }) => {
    const charts = await chartsOf(data);
    return runChange(
      Effect.flatMap(SongLibrary, (library) => library.putCharts(context.admin, data.code, charts)),
    );
  });

export const $hideSong = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ ...Code.fields, isHidden: Schema.Boolean })))
  .handler(({ data: { code, isHidden }, context }) =>
    runChange(
      Effect.flatMap(SongLibrary, (library) => library.setHidden(context.admin, code, isHidden)),
    ),
  );

export const $deleteSong = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(SongLibrary, (library) => library.remove(context.admin, data.code))),
  );

const Colour = Schema.String.check(Schema.isPattern(/^#[0-9a-f]{6}$/));

export const $putAlbumLook = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          group: NumberText,
          picture: Schema.optionalKey(Upload),
          colour: Colour,
          textColour: Colour,
        }),
      ),
    ),
  )
  .handler(async ({ data: { group, colour, textColour, ...files }, context }) => {
    const picture = files.picture && (await bytesOf(files.picture));
    return runChange(
      Effect.flatMap(SongLibrary, (library) =>
        library.putLook(context.admin, group, { picture, colour, textColour }),
      ),
    );
  });
