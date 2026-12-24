import {
  EDGE_SIZES,
  type EdgeSize,
  PICTURE_SIZES,
  type PictureKind,
  uploadName,
  uploadPath,
} from "@sslo/content/pictures";
import { Database } from "@sslo/database/Database";
import { pictures } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { GameTables } from "./gameTables.server";
import { Refused } from "./refused.server";

/** Room for what a PNG file has besides its pixels. */
const LARGEST_EXTRA = 10_000;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Where the first chunk of every PNG file keeps the width. The height comes right after it. */
const WIDTH_AT = 16;

/** The border around a card, in the sizes the game asks for. */
export type EdgePictures = Readonly<Record<EdgeSize, Uint8Array>>;

const EDGE_KINDS = {
  Large: "largeEdge",
  Small: "smallEdge",
  Collection: "smallEdge",
} as const satisfies Record<EdgeSize, PictureKind>;

const isUsable = (png: Uint8Array, kind: PictureKind): boolean => {
  const { width, height } = PICTURE_SIZES[kind];
  if (png.length < WIDTH_AT + 8 || png.length > width * height * 4 + LARGEST_EXTRA) return false;
  if (SIGNATURE.some((byte, index) => png[index] !== byte)) return false;
  const header = new DataView(png.buffer, png.byteOffset);
  return header.getUint32(WIDTH_AT) === width && header.getUint32(WIDTH_AT + 4) === height;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { gameFile } = yield* GameTables;

  const check = (kind: PictureKind, png: Uint8Array) =>
    isUsable(png, kind) ? Effect.void : Effect.fail(new Refused({ reason: "unusable_picture" }));

  const store = (files: ReadonlyArray<readonly [name: string, png: Uint8Array]>) =>
    db
      .insert(pictures)
      .values(files.map(([name, png]) => ({ name, png: Buffer.from(png) })))
      .onConflictDoNothing()
      .pipe(Effect.orDie);

  /** Keeps a picture and returns its path. The browser has already brought it to the right size. */
  const save = Effect.fn("Pictures.save")(function* (kind: PictureKind, png: Uint8Array) {
    yield* check(kind, png);
    const name = new Bun.CryptoHasher("sha256").update(png).digest("hex");
    yield* store([[name, png]]);
    return uploadPath(name);
  });

  /** All sizes share one path, which the game adds the size to. */
  const saveEdge = Effect.fn("Pictures.saveEdge")(function* (edge: EdgePictures) {
    yield* Effect.forEach(EDGE_SIZES, (size) => check(EDGE_KINDS[size], edge[size]));
    const hasher = new Bun.CryptoHasher("sha256");
    for (const size of EDGE_SIZES) hasher.update(edge[size]);
    const name = hasher.digest("hex");
    yield* store(EDGE_SIZES.map((size) => [`${name}_${size}`, edge[size]]));
    return uploadPath(name);
  });

  /** An uploaded picture or one of the original game. */
  const read = Effect.fn("Pictures.read")(function* (path: string) {
    const name = uploadName(path);
    if (name === undefined) {
      const file = gameFile(path);
      return file === undefined
        ? undefined
        : new Blob([yield* Effect.promise(() => Bun.file(file).bytes())]);
    }
    const [row] = yield* db.select().from(pictures).where(eq(pictures.name, name));
    return row && new Blob([new Uint8Array(row.png)]);
  }, Effect.orDie);

  /** Whether the game could show it. */
  const exists = (path: string) => Effect.map(read(path), (picture) => picture !== undefined);

  return { save, saveEdge, read, exists };
});

export class Pictures extends Context.Service<Pictures, Effect.Success<typeof make>>()(
  "@sslo/admin/Pictures",
) {
  static readonly layer = Layer.effect(Pictures, make);
}
