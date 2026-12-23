import {
  customPictureHash,
  customPicturePath,
  PICTURE_SIZES,
  type PictureKind,
} from "@sslo/content/customThemes";
import { Database } from "@sslo/database/Database";
import { pictures } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer, Schema } from "effect";
import { GameTables } from "./gameTables.server";

/** Twice what the largest pictures of the original game need. */
const LARGEST_FILE = 400_000;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Where the first chunk of every PNG file keeps the width. The height comes right after it. */
const WIDTH_AT = 16;

/** Not a PNG, or not of the size the game needs. */
export class UnusablePicture extends Schema.TaggedError<UnusablePicture>()("UnusablePicture", {}) {}

const isUsable = (png: Uint8Array, kind: PictureKind): boolean => {
  if (png.length < WIDTH_AT + 8 || png.length > LARGEST_FILE) return false;
  if (SIGNATURE.some((byte, index) => png[index] !== byte)) return false;
  const header = new DataView(png.buffer, png.byteOffset);
  const { width, height } = PICTURE_SIZES[kind];
  return header.getUint32(WIDTH_AT) === width && header.getUint32(WIDTH_AT + 4) === height;
};

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { gameFile } = yield* GameTables;

  /** Keeps a picture and returns its path. The browser has already brought it to the right size. */
  const save = Effect.fn("Pictures.save")(function* (kind: PictureKind, png: Uint8Array) {
    if (!isUsable(png, kind)) return yield* new UnusablePicture();
    const hash = new Bun.CryptoHasher("sha256").update(png).digest("hex");
    yield* db
      .insert(pictures)
      .values({ hash, png: Buffer.from(png) })
      .onConflictDoNothing()
      .pipe(Effect.orDie);
    return customPicturePath(hash);
  });

  /** An uploaded picture or one of the original game. */
  const read = Effect.fn("Pictures.read")(function* (path: string) {
    const hash = customPictureHash(path);
    if (hash === undefined) {
      const file = gameFile(path);
      return file === undefined
        ? undefined
        : new Blob([yield* Effect.promise(() => Bun.file(file).bytes())]);
    }
    const [row] = yield* db.select().from(pictures).where(eq(pictures.hash, hash));
    return row && new Blob([new Uint8Array(row.png)]);
  }, Effect.orDie);

  return { save, read };
});

export class Pictures extends Context.Service<Pictures, Effect.Success<typeof make>>()(
  "@sslo/admin/Pictures",
) {
  static readonly layer = Layer.effect(Pictures, make);
}
