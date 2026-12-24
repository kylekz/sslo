import { bytesOf, Code, Name, NumberText, runChange, Upload } from "@/lib/server/forms.server";
import { GroupLibrary, type Lineup } from "@/lib/server/groupLibrary.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { KoreanDay } from "@sslo/content/koreanDays";
import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchGroups = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(GroupLibrary, (library) => library.list())));

export const $fetchGroup = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(async ({ data }) => {
    const group = await run(Effect.flatMap(GroupLibrary, (library) => library.find(data.code)));
    if (group === undefined) throw notFound();
    return group;
  });

export const $fetchArtists = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(GroupLibrary, (library) => library.listArtists())));

/** A solo artist's name with each position behind it. */
const SoloLettering = Schema.Struct({ vocal: Upload, dance: Upload, rhythm: Upload });

const soloLetteringOf = async ({ vocal, dance, rhythm }: typeof SoloLettering.Type) => {
  const [Vocal, Dance, Rhythm] = await Promise.all([
    bytesOf(vocal),
    bytesOf(dance),
    bytesOf(rhythm),
  ]);
  return { Vocal, Dance, Rhythm };
};

const NewLook = Schema.Struct({ name: Name, emblem: Upload, cover: Upload, background: Upload });

export const $createGroup = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Union([
          Schema.Struct({
            ...NewLook.fields,
            artists: Schema.fromJsonString(Schema.Array(Schema.Int)),
          }),
          Schema.Struct({ ...NewLook.fields, artist: NumberText, ...SoloLettering.fields }),
        ]),
      ),
    ),
  )
  .handler(async ({ data, context }) => {
    const [emblem, cover, background] = await Promise.all([
      bytesOf(data.emblem),
      bytesOf(data.cover),
      bytesOf(data.background),
    ]);
    const lineup: Lineup =
      "artists" in data
        ? { kind: "group", artists: data.artists }
        : { kind: "solo", artist: data.artist, lettering: await soloLetteringOf(data) };
    return run(
      Effect.flatMap(GroupLibrary, (library) =>
        library.create(context.admin, { name: data.name, emblem, cover, background }, lineup),
      ),
    );
  });

export const $changeGroup = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          name: Name,
          emblem: Schema.optionalKey(Upload),
          cover: Schema.optionalKey(Upload),
          background: Schema.optionalKey(Upload),
        }),
      ),
    ),
  )
  .handler(async ({ data, context }) => {
    const look = {
      name: data.name,
      emblem: data.emblem && (await bytesOf(data.emblem)),
      cover: data.cover && (await bytesOf(data.cover)),
      background: data.background && (await bytesOf(data.background)),
    };
    return runChange(
      Effect.flatMap(GroupLibrary, (library) => library.changeLook(context.admin, data.code, look)),
    );
  });

export const $deleteGroup = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(Effect.flatMap(GroupLibrary, (library) => library.remove(context.admin, data.code))),
  );

export const $moveSong = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ song: Schema.Int, group: Schema.Int })))
  .handler(({ data: { song, group }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.moveSong(context.admin, song, group)),
    ),
  );

const Position = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 11 }));

export const $addMember = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.Struct({ group: Schema.Int, artist: Schema.Int, position: Position }),
    ),
  )
  .handler(({ data: { group, artist, position }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.addMember(context.admin, group, artist, position),
      ),
    ),
  );

export const $moveMember = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Schema.Struct({ ...Code.fields, position: Position })))
  .handler(({ data: { code, position }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.moveMember(context.admin, code, position)),
    ),
  );

/** An artist's face, in any of its forms. */
const Faces = Schema.Struct({
  portrait: Schema.optionalKey(Upload),
  smallPlaceholder: Schema.optionalKey(Upload),
  largePlaceholder: Schema.optionalKey(Upload),
});

const facesOf = async ({ portrait, smallPlaceholder, largePlaceholder }: typeof Faces.Type) => ({
  portrait: portrait && (await bytesOf(portrait)),
  placeholder:
    smallPlaceholder && largePlaceholder
      ? { small: await bytesOf(smallPlaceholder), large: await bytesOf(largePlaceholder) }
      : undefined,
});

export const $putMemberPictures = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          ...Faces.fields,
          lettering: Schema.optionalKey(Upload),
        }),
      ),
    ),
  )
  .handler(async ({ data, context }) => {
    const pictures = {
      ...(await facesOf(data)),
      lettering: data.lettering && (await bytesOf(data.lettering)),
    };
    return runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.putMemberPictures(context.admin, data.code, pictures),
      ),
    );
  });

export const $removeMember = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.removeMember(context.admin, data.code)),
    ),
  );

/** A field that was left empty arrives as an empty text. */
const optional = <A extends string>(value: A | ""): A | null => (value === "" ? null : value);

const Day = Schema.Union([KoreanDay, Schema.Literal("")]);

const Profile = Schema.Struct({
  name: Name,
  birthday: Day,
  debutedOn: Day,
  debutAlbum: Schema.Trimmed.check(Schema.isMaxLength(60), Schema.isPattern(/^[^<>]*$/)),
  lettering: Upload,
});

const profileOf = async ({
  name,
  birthday,
  debutedOn,
  debutAlbum,
  lettering,
}: typeof Profile.Type) => ({
  name,
  birthday: optional(birthday),
  debutedOn: optional(debutedOn),
  debutAlbum: optional(debutAlbum),
  lettering: await bytesOf(lettering),
});

export const $createArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          ...Profile.fields,
          portrait: Upload,
          smallPlaceholder: Upload,
          largePlaceholder: Upload,
        }),
      ),
    ),
  )
  .handler(async ({ data, context }) => {
    const profile = await profileOf(data);
    const [portrait, small, large] = await Promise.all([
      bytesOf(data.portrait),
      bytesOf(data.smallPlaceholder),
      bytesOf(data.largePlaceholder),
    ]);
    return runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.createArtist(context.admin, profile, { portrait, placeholder: { small, large } }),
      ),
    );
  });

export const $changeArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          ...Profile.fields,
          ...SoloLettering.fields,
          ...Faces.fields,
        }),
      ),
    ),
  )
  .handler(async ({ data, context }) => {
    const [profile, soloLettering, pictures] = await Promise.all([
      profileOf(data),
      soloLetteringOf(data),
      facesOf(data),
    ]);
    return runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.changeArtist(context.admin, data.code, profile, soloLettering, pictures),
      ),
    );
  });

export const $deleteArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.removeArtist(context.admin, data.code)),
    ),
  );
