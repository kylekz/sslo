import {
  CardFiles,
  Code,
  gameText,
  Name,
  NumberText,
  runChange,
  runFind,
  Upload,
} from "@/lib/server/forms.server";
import { GroupLibrary } from "@/lib/server/groupLibrary.server";
import { adminMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { GROUP_SIZE } from "@sslo/content/catalog";
import { KoreanDay } from "@sslo/content/koreanDays";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema, SchemaGetter } from "effect";

export const $fetchGroups = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(GroupLibrary, (library) => library.list())));

export const $fetchGroup = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data }) =>
    runFind(Effect.flatMap(GroupLibrary, (library) => library.find(data.code))),
  );

export const $fetchArtists = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(() => run(Effect.flatMap(GroupLibrary, (library) => library.listArtists())));

/** A solo artist's name with each position behind it. */
const SoloLettering = Schema.Struct({ Vocal: Upload, Dance: Upload, Rhythm: Upload });

export const $createGroup = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          name: Name,
          emblem: Upload,
          cover: Upload,
          background: Upload,
          lineup: Schema.Union([
            Schema.Struct({
              kind: Schema.Literal("group"),
              artists: Schema.fromJsonString(Schema.Array(Schema.Int)),
            }),
            Schema.Struct({
              kind: Schema.Literal("solo"),
              artist: NumberText,
              lettering: SoloLettering,
            }),
          ]),
        }),
      ),
    ),
  )
  .handler(({ data: { lineup, ...look }, context }) =>
    run(Effect.flatMap(GroupLibrary, (library) => library.create(context.admin, look, lineup))),
  );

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
  .handler(({ data: { code, ...look }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.changeLook(context.admin, code, look)),
    ),
  );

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

const Position = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: GROUP_SIZE.largest - 1 }),
);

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

export const $putMemberPictures = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          portrait: Schema.optionalKey(Upload),
          placeholder: Schema.optionalKey(CardFiles),
          lettering: Schema.optionalKey(Upload),
        }),
      ),
    ),
  )
  .handler(({ data: { code, ...pictures }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.putMemberPictures(context.admin, code, pictures),
      ),
    ),
  );

export const $removeMember = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.removeMember(context.admin, data.code)),
    ),
  );

/** A field that was left empty arrives as an empty text. */
const Empty = Schema.Trim.check(Schema.isMaxLength(0)).pipe(
  Schema.decodeTo(Schema.Null, {
    decode: SchemaGetter.transform(() => null),
    encode: SchemaGetter.transform(() => ""),
  }),
);

const Profile = {
  name: Name,
  birthday: Schema.Union([Empty, KoreanDay]),
  debutedOn: Schema.Union([Empty, KoreanDay]),
  debutAlbum: Schema.Union([Empty, gameText(60)]),
  lettering: Upload,
};

export const $createArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(Schema.Struct({ ...Profile, portrait: Upload, placeholder: CardFiles })),
    ),
  )
  .handler(({ data: { portrait, placeholder, ...profile }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.createArtist(context.admin, profile, { portrait, placeholder }),
      ),
    ),
  );

export const $changeArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(
    Schema.toStandardSchemaV1(
      Schema.fromFormData(
        Schema.Struct({
          code: NumberText,
          ...Profile,
          soloLettering: SoloLettering,
          portrait: Schema.optionalKey(Upload),
          placeholder: Schema.optionalKey(CardFiles),
        }),
      ),
    ),
  )
  .handler(({ data: { code, soloLettering, portrait, placeholder, ...profile }, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) =>
        library.changeArtist(context.admin, code, profile, soloLettering, {
          portrait,
          placeholder,
        }),
      ),
    ),
  );

export const $deleteArtist = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(Schema.toStandardSchemaV1(Code))
  .handler(({ data, context }) =>
    runChange(
      Effect.flatMap(GroupLibrary, (library) => library.removeArtist(context.admin, data.code)),
    ),
  );
