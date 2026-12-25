/** Builds our own code for the game, and makes the Android game load it. See docs/mod.md. */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { ZipEntry } from "node:zlib";

const SOURCES = join(import.meta.dirname, "../mod");
const LIBRARY = "libsslo.so";
const TARGET = "aarch64-linux-android24";
/** Android's own libraries that ours uses. Every phone has them. */
const SYSTEM_LIBRARIES = ["c", "dl", "log"];

/** Apple's compiler can write code for Android, but its linker cannot. Rust comes with one that can. */
const findLinker = async (): Promise<string> => {
  const installed = Bun.which("ld.lld");
  if (installed !== null) return installed;
  const rust = join(homedir(), ".rustup/toolchains");
  for await (const file of new Bun.Glob("*/lib/rustlib/*/bin/gcc-ld/ld.lld").scan(rust))
    return join(rust, file);
  throw new Error("The test tools need the linker ld.lld. Install it with `brew install lld`");
};

export const findSources = async (): Promise<ReadonlyArray<string>> =>
  (await readdir(SOURCES)).filter((name) => name.endsWith(".c")).map((name) => join(SOURCES, name));

/** The library as a file of the package that has the game's code. */
export const buildMod = async (): Promise<ZipEntry> => {
  const linker = await findLinker();
  const folder = await mkdtemp(join(tmpdir(), "sslo-mod-"));
  const library = join(folder, LIBRARY);
  try {
    // Empty ones with the right names are enough for the linker, so nobody needs Android's development kit
    const empty = join(folder, "empty.o");
    await Bun.$`xcrun clang -target ${TARGET} -x c -c /dev/null -o ${empty}`.quiet();
    for (const name of SYSTEM_LIBRARIES)
      await Bun.$`${linker} -shared -soname lib${name}.so ${empty} -o ${join(folder, `lib${name}.so`)}`.quiet();
    const sources = await findSources();
    const objects = sources.map((_, index) => join(folder, `${index}.o`));
    for (const [index, source] of sources.entries()) {
      const { exitCode, stderr } =
        await Bun.$`xcrun clang -target ${TARGET} -ffreestanding -fPIC -fvisibility=hidden -O2 -Wall -Wextra -Werror -c ${source} -o ${objects[index]}`
          .quiet()
          .nothrow();
      if (exitCode !== 0) throw new Error(stderr.toString());
    }
    await Bun.$`${linker} -shared -soname ${LIBRARY} -z undefs -z max-page-size=16384 --no-as-needed ${objects} -L${folder} ${SYSTEM_LIBRARIES.map((name) => `-l${name}`)} -o ${library}`.quiet();
    return await ZipEntry.create(
      `lib/arm64-v8a/${LIBRARY}`,
      Buffer.from(await Bun.file(library).arrayBuffer()),
      { mode: 0o755 },
    );
  } finally {
    await rm(folder, { recursive: true });
  }
};

/** A function that the game offers and nobody uses. Its name makes room for that of our library. */
const UNUSED_NAME = "UnityAdsEngineSetDidFinishCallback";
/** Numbers of the ELF format. */
const SEGMENT = { load: 1, dynamic: 2 };
const TAG = { end: 0, library: 1, names: 5 };
const SEGMENT_SIZE = 56;
const ENTRY_SIZE = 16;

const readNumber = (program: Buffer, position: number) => Number(program.readBigUInt64LE(position));

/** Adds our library to the list of those that Android loads together with the game's code. */
export const loadMod = (original: Buffer): Buffer => {
  const program = Buffer.from(original);
  const segments = Array.from({ length: program.readUInt16LE(56) }, (_, index) => {
    const position = readNumber(program, 32) + index * SEGMENT_SIZE;
    return {
      type: program.readUInt32LE(position),
      offset: readNumber(program, position + 8),
      address: readNumber(program, position + 16),
      size: readNumber(program, position + 32),
    };
  });
  const list = segments.find(({ type }) => type === SEGMENT.dynamic);
  if (list === undefined) throw new Error("The game's code has no list of libraries");
  const entries = Array.from({ length: list.size / ENTRY_SIZE }, (_, index) => {
    const position = list.offset + index * ENTRY_SIZE;
    return {
      position,
      tag: readNumber(program, position),
      value: readNumber(program, position + 8),
    };
  });
  const namesAt = entries.find(({ tag }) => tag === TAG.names)?.value ?? 0;
  const segment = segments.find(
    ({ type, address, size }) =>
      type === SEGMENT.load && namesAt >= address && namesAt < address + size,
  );
  const [end, spare] = entries.filter(({ tag }) => tag === TAG.end);
  if (segment === undefined || end === undefined || spare === undefined)
    throw new Error("The game's code has no room for another library");
  const names = namesAt - segment.address + segment.offset;
  const name = program.indexOf(`\0${UNUSED_NAME}\0`, names) + 1;
  if (name === 0) throw new Error(`${UNUSED_NAME} is not in the game. Is this version 3.12.4?`);
  program.write(`${LIBRARY}\0`, name);
  program.writeBigUInt64LE(BigInt(TAG.library), end.position);
  program.writeBigUInt64LE(BigInt(name - names), end.position + 8);
  return program;
};
