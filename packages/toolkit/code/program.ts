/** Reads the compiled code of the game: Android's ELF format, and Apple's Mach-O. Both are for arm64. */

/** A part of the file, and where it is in memory while the game runs. */
interface Section {
  readonly address: number;
  readonly offset: number;
  /** How much of it is in the file. The rest is zeros. */
  readonly size: number;
  readonly isCode: boolean;
}

export interface Program {
  readonly bytes: Buffer;
  readonly sections: ReadonlyArray<Section>;
  /** Address -> what is there once the game is loaded, for every pointer that the system fills in. */
  readonly pointers: ReadonlyMap<number, number>;
}

/** Addresses of 64 bits. The ones in these files fit into a number. */
const readAddress = (bytes: Buffer, offset: number): number =>
  Number(bytes.readBigUInt64LE(offset));

const PROGRAM_HEADER_SIZE = 56;
const LOADED = 1;
const DYNAMIC = 2;
const RELOCATIONS = 7;
const RELOCATIONS_SIZE = 8;
const RELATIVE = 1027;

const readElf = (bytes: Buffer): Program => {
  const start = readAddress(bytes, 32);
  const headers = Array.from({ length: bytes.readUInt16LE(56) }, (_, index) => {
    const at = start + index * PROGRAM_HEADER_SIZE;
    return {
      kind: bytes.readUInt32LE(at),
      isCode: (bytes.readUInt32LE(at + 4) & 1) !== 0,
      offset: readAddress(bytes, at + 8),
      address: readAddress(bytes, at + 16),
      size: readAddress(bytes, at + 32),
    };
  });
  const sections = headers.filter(({ kind }) => kind === LOADED);
  const settings = new Map<number, number>();
  for (const { offset, size } of headers.filter(({ kind }) => kind === DYNAMIC))
    for (let at = offset; at < offset + size; at += 16)
      settings.set(readAddress(bytes, at), readAddress(bytes, at + 8));

  const pointers = new Map<number, number>();
  const list = offsetIn(sections, settings.get(RELOCATIONS) ?? -1);
  if (list !== undefined)
    for (let at = list; at < list + (settings.get(RELOCATIONS_SIZE) ?? 0); at += 24)
      if (bytes.readUInt32LE(at + 8) === RELATIVE)
        pointers.set(readAddress(bytes, at), Number(bytes.readBigInt64LE(at + 16)));
  return { bytes, sections, pointers };
};

const SEGMENT = 0x19;
const POINTER_LIST = 0x80000022;
/** Kinds of sections that are filled with zeros and not in the file. */
const EMPTY_KINDS = [1, 12];

/** Thin 64-bit files. Uses sections instead of segments, because __TEXT also contains data. */
const readMachO = (bytes: Buffer): Program => {
  const sections: Array<Section> = [];
  const segments: Array<number> = [];
  let list = { offset: 0, size: 0 };
  let at = 32;
  for (let left = bytes.readUInt32LE(16); left > 0; left--) {
    const command = bytes.readUInt32LE(at);
    const size = bytes.readUInt32LE(at + 4);
    if (command === SEGMENT) {
      segments.push(readAddress(bytes, at + 24));
      for (let section = at + 72; section < at + size; section += 80) {
        const flags = bytes.readUInt32LE(section + 64);
        sections.push({
          address: readAddress(bytes, section + 32),
          offset: bytes.readUInt32LE(section + 48),
          size: EMPTY_KINDS.includes(flags & 0xff) ? 0 : readAddress(bytes, section + 40),
          isCode: flags >>> 31 === 1,
        });
      }
    }
    if (command === POINTER_LIST)
      list = { offset: bytes.readUInt32LE(at + 8), size: bytes.readUInt32LE(at + 12) };
    at += size;
  }
  const pointers = new Map<number, number>();
  for (const address of listPointers(bytes, list, segments)) {
    // The file already has their values, as if it were loaded at its own address
    const offset = offsetIn(sections, address);
    if (offset !== undefined) pointers.set(address, readAddress(bytes, offset));
  }
  return { bytes, sections, pointers };
};

/** Apple packs the list of pointers into small instructions: move to a place, then mark some pointers in a row. */
const listPointers = function* (
  bytes: Buffer,
  { offset, size }: { readonly offset: number; readonly size: number },
  segments: ReadonlyArray<number>,
): Generator<number> {
  let at = offset;
  let address = 0;
  /** Numbers of any length, with seven bits in each byte. */
  const readNumber = (): number => {
    let value = 0;
    let factor = 1;
    for (;;) {
      const byte = bytes.readUInt8(at++);
      value += (byte & 0x7f) * factor;
      factor *= 0x80;
      if (byte < 0x80) return value;
    }
  };
  while (at < offset + size) {
    const instruction = bytes.readUInt8(at++);
    const small = instruction & 15;
    let count = 0;
    let gap = 0;
    switch (instruction >> 4) {
      case 2:
        address = (segments[small] ?? 0) + readNumber();
        break;
      case 3:
        address += readNumber();
        break;
      case 4:
        address += 8 * small;
        break;
      case 5:
        count = small;
        break;
      case 6:
        count = readNumber();
        break;
      case 7:
        count = 1;
        gap = readNumber();
        break;
      case 8:
        count = readNumber();
        gap = readNumber();
        break;
    }
    for (; count > 0; count--) {
      yield address;
      address += 8 + gap;
    }
  }
};

const offsetIn = (sections: ReadonlyArray<Section>, address: number): number | undefined => {
  const section = sections.find(
    (candidate) => candidate.address <= address && address < candidate.address + candidate.size,
  );
  return section && address - section.address + section.offset;
};

const ELF = 0x464c457f;

export const readProgram = (bytes: Buffer): Program =>
  bytes.readUInt32LE(0) === ELF ? readElf(bytes) : readMachO(bytes);

/** Where something in memory is in the file. */
export const offsetOf = ({ sections }: Program, address: number): number | undefined =>
  offsetIn(sections, address);

export const addressOf = ({ sections }: Program, offset: number): number => {
  const section = sections.find(
    (candidate) => candidate.offset <= offset && offset < candidate.offset + candidate.size,
  );
  if (section === undefined) throw new Error(`nothing is loaded from ${offset}`);
  return offset - section.offset + section.address;
};

/** The 64 bits at an address, usually another address. */
export const read = (program: Program, address: number): number | undefined => {
  const pointer = program.pointers.get(address);
  if (pointer !== undefined) return pointer;
  const offset = offsetOf(program, address);
  return offset === undefined ? undefined : readAddress(program.bytes, offset);
};

export const readText = (program: Program, address: number): string | undefined => {
  const offset = offsetOf(program, address);
  return offset === undefined
    ? undefined
    : program.bytes.toString("utf8", offset, program.bytes.indexOf(0, offset));
};
