import { createWriteStream } from "node:fs";
import { rename } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createZipArchive, ZipEntry, ZipFile } from "node:zlib";

export const withZip = async <A>(path: string, use: (zip: ZipFile) => Promise<A>): Promise<A> => {
  const zip = await ZipFile.open(path);
  try {
    return await use(zip);
  } finally {
    await zip.close();
  }
};

export const readEntry = async (zip: ZipFile, name: string): Promise<Buffer> =>
  (await zip.get(name)).content();

/** Saves a file from a package without holding it in memory, because some have more than a gigabyte. */
export const saveEntry = async (zip: ZipFile, name: string, target: string): Promise<void> => {
  await pipeline(await zip.stream(name), createWriteStream(target));
};

/** Gets the name of a file and a way to read it. Returns its new content, or whether to keep it as it is. */
export type Change = (
  name: string,
  read: () => Promise<Buffer>,
) => Promise<Buffer | "keep" | "drop">;

const STORED = 0;

/**
 * Copies a package and changes some of its files. The others keep their compressed bytes, and all of them their
 * permissions and whether they are compressed, because Android refuses packages where that is different.
 */
export const changeZip = async (
  source: string,
  target: string,
  change: Change,
  added: ReadonlyArray<ZipEntry> = [],
): Promise<void> => {
  const unfinished = `${target}.part`;
  await withZip(source, async (zip) => {
    const entries = async function* () {
      for (const entry of zip.valuesSync()) {
        const content = await change(entry.name, () => entry.content());
        if (content === "drop") continue;
        yield content === "keep"
          ? entry
          : await ZipEntry.create(entry.name, content, {
              mode: entry.mode,
              modified: entry.modified,
              method: entry.method === STORED ? "store" : "deflate",
            });
      }
      yield* added;
    };
    await pipeline(createZipArchive(entries()), createWriteStream(unfinished));
  });
  await rename(unfinished, target);
};
