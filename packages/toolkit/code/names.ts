/** Finds the names of the game's classes, methods and fields. Unity keeps them in a file next to the compiled code. */
import { addressOf, offsetOf, type Program, read, readText } from "./program.ts";

/** The parts of the file with the names, by their place in its list of contents. */
const PART = {
  literals: 0,
  literalText: 1,
  names: 2,
  methods: 5,
  parameters: 10,
  fields: 11,
  classes: 19,
  libraries: 20,
};
const SIZE = { class: 88, method: 32, parameter: 12, field: 12, library: 40 };

const SIMPLE_TYPES = new Map([
  [1, "void"],
  [2, "bool"],
  [3, "char"],
  [4, "sbyte"],
  [5, "byte"],
  [6, "short"],
  [7, "ushort"],
  [8, "int"],
  [9, "uint"],
  [10, "long"],
  [11, "ulong"],
  [12, "float"],
  [13, "double"],
  [14, "string"],
  [0x18, "IntPtr"],
  [0x1c, "object"],
]);
const DEEPEST = 6;

export interface Method {
  /** Class::method */
  readonly name: string;
  /** 0 if it has no code of its own. */
  readonly address: number;
}

export interface Field {
  readonly offset: number;
  readonly type: string;
  readonly name: string;
  readonly isStatic: boolean;
  readonly isConstant: boolean;
}

/** Every text in the code, and where in the file it is. */
export const readTexts = function* (metadata: Buffer) {
  const list = metadata.readInt32LE(8 + PART.literals * 8);
  const size = metadata.readInt32LE(12 + PART.literals * 8);
  const start = metadata.readInt32LE(8 + PART.literalText * 8);
  for (let at = list; at < list + size; at += 8) {
    const place = start + metadata.readInt32LE(at + 4);
    yield { place, text: metadata.toString("utf8", place, place + metadata.readUInt32LE(at)) };
  }
};

const ofNumber = (value: number): Buffer => {
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32LE(value);
  return bytes;
};

/** g_MetadataRegistration has the number of types twice, 16 bytes apart, before the field offsets and the type sizes. */
const findRegistration = (program: Program, classCount: number): number => {
  const count = ofNumber(classCount);
  const { bytes } = program;
  for (let at = bytes.indexOf(count); at >= 0; at = bytes.indexOf(count, at + 1))
    if (bytes.compare(count, 0, 8, at + 16, at + 24) === 0) return addressOf(program, at) - 80;
  throw new Error("The code has no list of types. Is this version 3.12.4?");
};

/** Each C# library has a record that starts with its name, and g_CodeRegistration a list of pointers to these records. */
const readLibraries = (program: Program) => {
  const { bytes, pointers } = program;
  const libraryAt = (address: number) => {
    const record = read(program, address);
    const name = record && readText(program, read(program, record) ?? 0);
    return record && name && name.endsWith(".dll") ? { record, name } : undefined;
  };
  const pointerTo = (address: number): number => {
    for (const [place, target] of pointers) if (target === address) return place;
    throw new Error("The code has no list of libraries. Is this version 3.12.4?");
  };
  const known = addressOf(program, bytes.indexOf("\0Assembly-CSharp.dll\0") + 1);
  let first = pointerTo(pointerTo(known));
  while (libraryAt(first - 8)) first -= 8;
  const libraries = new Map<string, { readonly count: number; readonly methods: number }>();
  for (let at = first, library = libraryAt(at); library; at += 8, library = libraryAt(at))
    libraries.set(library.name, {
      count: read(program, library.record + 8) ?? 0,
      methods: read(program, library.record + 16) ?? 0,
    });
  return libraries;
};

export const readNames = (program: Program, metadata: Buffer) => {
  const partAt = (part: number) => metadata.readInt32LE(8 + part * 8);
  const partSize = (part: number) => metadata.readInt32LE(12 + part * 8);
  const literals = partAt(PART.literals);
  const literalText = partAt(PART.literalText);
  const names = partAt(PART.names);
  const methodList = partAt(PART.methods);
  const parameters = partAt(PART.parameters);
  const fieldList = partAt(PART.fields);
  const classes = partAt(PART.classes);
  const libraryList = partAt(PART.libraries);
  const classCount = partSize(PART.classes) / SIZE.class;
  const registration = findRegistration(program, classCount);
  const types = read(program, registration + 56) ?? 0;
  const fieldOffsets = read(program, registration + 88) ?? 0;
  const genericMethods = read(program, registration + 72) ?? 0;

  const nameAt = (index: number): string =>
    metadata.toString("utf8", names + index, metadata.indexOf(0, names + index));
  const int = (address: number): number => {
    const offset = offsetOf(program, address);
    return offset === undefined ? 0 : program.bytes.readUInt32LE(offset);
  };

  const typeAt = (address: number, depth = 0): string => {
    if (address === 0 || depth > DEEPEST) return "?";
    const data = read(program, address) ?? 0;
    const kind = (int(address + 8) >> 16) & 0xff;
    const simple = SIMPLE_TYPES.get(kind);
    if (simple !== undefined) return simple;
    switch (kind) {
      case 0x11:
      case 0x12:
        return className(int(address));
      case 0x1d:
        return `${typeAt(data, depth + 1)}[]`;
      case 0x15: {
        const base = typeAt(read(program, data) ?? 0, depth + 1);
        const list = read(program, data + 8);
        if (!list) return base;
        const first = read(program, list + 8) ?? 0;
        const inner = Array.from({ length: read(program, list) ?? 0 }, (_, index) =>
          typeAt(read(program, first + 8 * index) ?? 0, depth + 1),
        );
        return `${base.split("`")[0]}<${inner.join(", ")}>`;
      }
      case 0x13:
      case 0x1e:
        return `T${int(address) & 0xffff}`;
      default:
        return `k0x${kind.toString(16)}`;
    }
  };
  const typeName = (index: number): string => typeAt(read(program, types + 8 * index) ?? 0);

  const classNames = new Map<number, string>();
  const className = (index: number): string => {
    const known = classNames.get(index);
    if (known !== undefined) return known;
    const at = classes + SIZE.class * index;
    const own = nameAt(metadata.readInt32LE(at));
    const outer = metadata.readInt32LE(at + 12);
    const name =
      outer === -1 ? own : `${className(int(read(program, types + 8 * outer) ?? 0))}.${own}`;
    classNames.set(index, name);
    return name;
  };

  /** Where C# has the class, or the class around it. Our own code needs it to find one, see docs/mod.md. */
  const namespaceOf = (index: number): string => {
    const at = classes + SIZE.class * index;
    const outer = metadata.readInt32LE(at + 12);
    return outer === -1
      ? nameAt(metadata.readInt32LE(at + 4))
      : namespaceOf(int(read(program, types + 8 * outer) ?? 0));
  };

  const methods = new Map<number, Method>();
  const libraries = readLibraries(program);
  for (let at = libraryList; at < libraryList + partSize(PART.libraries); at += SIZE.library) {
    const library = libraries.get(nameAt(metadata.readInt32LE(at)));
    if (library === undefined) continue;
    const firstClass = metadata.readInt32LE(at + 8);
    const lastClass = firstClass + metadata.readUInt32LE(at + 12);
    for (let index = firstClass; index < lastClass; index++) {
      const owner = classes + SIZE.class * index;
      const firstMethod = metadata.readInt32LE(owner + 36);
      const lastMethod = firstMethod + metadata.readUInt16LE(owner + 64);
      for (let method = firstMethod; method < lastMethod; method++) {
        const record = methodList + SIZE.method * method;
        const place = (metadata.readUInt32LE(record + 20) & 0xffffff) - 1;
        methods.set(method, {
          name: `${className(index)}::${nameAt(metadata.readInt32LE(record))}`,
          address: place < library.count ? (read(program, library.methods + 8 * place) ?? 0) : 0,
        });
      }
    }
  }

  const signatureOf = (method: number): string => {
    const record = methodList + SIZE.method * method;
    const first = metadata.readInt32LE(record + 12);
    const list = Array.from({ length: metadata.readUInt16LE(record + 30) }, (_, index) => {
      const at = parameters + SIZE.parameter * (first + index);
      return `${typeName(metadata.readInt32LE(at + 8))} ${nameAt(metadata.readInt32LE(at))}`;
    });
    return `${typeName(metadata.readInt32LE(record + 8))} (${list.join(", ")})`;
  };

  const fieldsOf = (index: number): ReadonlyArray<Field> => {
    const owner = classes + SIZE.class * index;
    const first = metadata.readInt32LE(owner + 32);
    const offsets = read(program, fieldOffsets + 8 * index);
    return Array.from({ length: metadata.readUInt16LE(owner + 68) }, (_, field) => {
      const at = fieldList + SIZE.field * (first + field);
      const type = metadata.readInt32LE(at + 4);
      const flags = int((read(program, types + 8 * type) ?? 0) + 8);
      return {
        offset: offsets ? int(offsets + 4 * field) : -1,
        type: typeName(type),
        name: nameAt(metadata.readInt32LE(at)),
        isStatic: (flags & 0x10) !== 0,
        isConstant: (flags & 0x40) !== 0,
      };
    });
  };

  const literalAt = (index: number): string => {
    const at = literals + 8 * index;
    const start = literalText + metadata.readInt32LE(at + 4);
    return metadata.toString("utf8", start, start + metadata.readUInt32LE(at));
  };

  /** What the code loads from a place that Unity fills in later, such as a text or a class. */
  const describe = (address: number): string | undefined => {
    const offset = offsetOf(program, address);
    if (offset === undefined || program.pointers.has(address)) return undefined;
    const value = program.bytes.readUInt32LE(offset);
    if (program.bytes.readUInt32LE(offset + 4) !== 0 || (value & 1) === 0) return undefined;
    const index = (value & 0x1ffffffe) >>> 1;
    switch (value >>> 29) {
      case 1:
      case 2:
        return `TYPE ${typeName(index)}`;
      case 3:
        return `METHOD ${methods.get(index)?.name ?? index}`;
      case 5:
        return `STR ${JSON.stringify(literalAt(index)).slice(0, 300)}`;
      case 6:
        return `METHODREF ${methods.get(int(genericMethods + 12 * index))?.name ?? index}`;
      default:
        return undefined;
    }
  };

  return { classCount, className, namespaceOf, methods, signatureOf, fieldsOf, describe };
};
export type Names = ReturnType<typeof readNames>;
