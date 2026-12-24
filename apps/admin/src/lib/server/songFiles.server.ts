import { songFileName, songFilePath } from "@sslo/content/songFiles";
import { Database } from "@sslo/database/Database";
import { songFiles } from "@sslo/database/schema";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { GameTables } from "./gameTables.server";

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const { gameFile } = yield* GameTables;

  /** Keeps a file under the hash of its content, and returns its path. The callers check what is in it. */
  const save = Effect.fn("SongFiles.save")(function* (content: Uint8Array, ending: "ogg" | "seq") {
    const name = `${new Bun.CryptoHasher("sha256").update(content).digest("hex")}.${ending}`;
    yield* db
      .insert(songFiles)
      .values({ name, content: Buffer.from(content) })
      .onConflictDoNothing()
      .pipe(Effect.orDie);
    return songFilePath(name);
  });

  /** An uploaded file or one of the original game. */
  const read = Effect.fn("SongFiles.read")(function* (path: string) {
    const name = songFileName(path);
    if (name === undefined) {
      const file = gameFile(path);
      return file === undefined ? undefined : yield* Effect.promise(() => Bun.file(file).bytes());
    }
    const [row] = yield* db
      .select()
      .from(songFiles)
      .where(eq(songFiles.name, name))
      .pipe(Effect.orDie);
    return row && new Uint8Array(row.content);
  });

  /** Whether the game could play it. */
  const exists = (path: string) => Effect.map(read(path), (file) => file !== undefined);

  return { save, read, exists };
});

/** Audio and charts, for songs and for the voices of artist packs. */
export class SongFiles extends Context.Service<SongFiles, Effect.Success<typeof make>>()(
  "@sslo/admin/SongFiles",
) {
  static readonly layer = Layer.effect(SongFiles, make);
}
