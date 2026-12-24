import { Context, Effect, FileSystem, Layer, Schema } from "effect";
import { join } from "node:path";
import { AppConfig } from "../AppConfig.ts";

const AssetContext = Schema.Struct({
  version: Schema.Int,
  context: Schema.Record(
    Schema.String,
    Schema.Struct({ file: Schema.String, version: Schema.Int }),
  ),
});

const make = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;

  /** Reads one of the files the toolkit's assets command writes. */
  const readJson = <A, I, R>(name: string, schema: Schema.Codec<A, I, R>) =>
    Effect.flatMap(
      files.readFileString(join(contentRoot, "work/cdn", name)),
      Schema.decodeUnknownEffect(Schema.fromJsonString(schema)),
    );

  /** Lists every data table and where to download it. */
  const assetContext = yield* readJson("context.json", AssetContext);
  const index = new Map(
    Object.entries(yield* readJson("index.json", Schema.Record(Schema.String, Schema.String))),
  );

  return {
    assetContext,
    /** What `sslo build tables` also uses for sounds that nobody has any more. */
    silence: join(contentRoot, "work/cdn/silent.ogg"),
    /** Finds a download by its path on the original CDN. The game's own cache names hide which file is which. */
    find: (path: string) => {
      const file = index.get(path);
      return file === undefined ? undefined : join(contentRoot, file);
    },
  };
});

export class Content extends Context.Service<Content, Effect.Success<typeof make>>()(
  "@sslo/server/http/Content",
) {
  static readonly layer = Layer.effect(Content, make);
}
