/** Looks up the original game's code: what a method does, what calls it, and which fields a class has. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { APP, REPOSITORY } from "../game/folders.ts";
import { type Method, type Names, readNames, readTexts } from "./names.ts";
import { offsetOf, type Program, read, readProgram } from "./program.ts";

const IPHONE_APP = join(REPOSITORY, "work/iphone/Payload/SuperStarLOONA.app");
const METADATA = "Data/Managed/Metadata/global-metadata.dat";

const GAMES = {
  android: {
    program: join(APP, "arm64/lib/arm64-v8a/libil2cpp.so"),
    metadata: join(APP, "base/assets/bin", METADATA),
    missing: "The game is not unpacked yet. Run `sslo setup` first",
  },
  iphone: {
    program: join(IPHONE_APP, "Frameworks/UnityFramework.framework/UnityFramework"),
    metadata: join(IPHONE_APP, METADATA),
    missing: "The iPhone game is not unpacked yet. Run `sslo iphone sign` first",
  },
};
export type Game = keyof typeof GAMES;

const readBuffer = async (path: string): Promise<Buffer> =>
  Buffer.from(await Bun.file(path).arrayBuffer());

const loadGame = async (game: Game) => {
  const paths = GAMES[game];
  if (!existsSync(paths.program)) throw new Error(paths.missing);
  const program = readProgram(await readBuffer(paths.program));
  return { program, names: readNames(program, await readBuffer(paths.metadata)) };
};

/** Prints the texts in the code that contain another one, and where they are in global-metadata.dat. */
export const showTexts = async (game: Game, part: string): Promise<void> => {
  const { metadata, missing } = GAMES[game];
  if (!existsSync(metadata)) throw new Error(missing);
  for (const { place, text } of readTexts(await readBuffer(metadata)))
    if (text.includes(part)) await Bun.write(Bun.stdout, `${hex(place)}  ${text}\n`);
};

const hex = (value: number): string => `0x${value.toString(16)}`;

/** Methods by the address of their code. Some share it, and then the first one is as good as any. */
const byAddress = (methods: Iterable<Method>): ReadonlyMap<number, string> => {
  const found = new Map<number, string>();
  for (const { address, name } of methods)
    if (address !== 0 && !found.has(address)) found.set(address, name);
  return found;
};

/** Without a next method, or if it is far away. */
const LONGEST = 0x3000;
const LAST = 0x400;

const findDisassembler = async (): Promise<string> =>
  Bun.which("llvm-objdump") ?? (await Bun.$`xcrun -f llvm-objdump`.quiet().text()).trim();

const LOAD = /^(\w+), \[?(\w+)(?:, #(0x[0-9a-f]+|\d+))?\]?$/;
const PAGE = /^(\w+), (0x[0-9a-f]+)/;
const INSTRUCTION = /^\s+([a-z][\w.]*)\s*(.*)$/;

/** Follows which addresses the registers hold, to say what the code loads and calls. */
const annotate = (program: Program, names: Names, called: ReadonlyMap<number, string>) => {
  const registers = new Map<string, number>();

  const constantAt = (register: string, address: number): string | undefined => {
    const offset = offsetOf(program, address);
    if (offset === undefined) return undefined;
    if (register.startsWith("d")) return `const ${program.bytes.readDoubleLE(offset)}`;
    return register.startsWith("s") ? `const ${program.bytes.readFloatLE(offset)}` : undefined;
  };

  const load = (target: string, source: string, address: number): string | undefined => {
    const value = read(program, address);
    const own = names.describe(address);
    const note = own ?? (value ? names.describe(value) : undefined);
    if (target !== source) registers.delete(target);
    if (value && program.pointers.has(address) && own === undefined) registers.set(target, value);
    return note ?? constantAt(target, address);
  };

  return (operation: string, operands: string): string | undefined => {
    if (operation === "adrp") {
      const [, register, page] = PAGE.exec(operands) ?? [];
      if (register !== undefined) registers.set(register, Number(page));
      return undefined;
    }
    if (operation === "bl" || operation === "b") {
      const [target] = /0x[0-9a-f]+$/.exec(operands) ?? [];
      return target === undefined ? undefined : called.get(Number(target));
    }
    if (operation !== "ldr" && operation !== "add") return undefined;
    const [, target, source, distance = "0"] = LOAD.exec(operands) ?? [];
    const base = source === undefined ? undefined : registers.get(source);
    if (target === undefined || source === undefined || base === undefined) return undefined;
    const address = base + Number(distance);
    if (operation === "ldr") return load(target, source, address);
    registers.set(target, address);
    return names.describe(address);
  };
};

export interface CodeOptions {
  /** Only the lines that say what they load or call. */
  readonly isBrief: boolean;
  /** Only the names, with parameters and results. */
  readonly isListing: boolean;
}

/** Patterns match Class::method, or with class: in front, the classes whose fields to show. */
export const showCode = async (
  game: Game,
  patterns: ReadonlyArray<string>,
  { isBrief, isListing }: CodeOptions,
): Promise<void> => {
  const { program, names } = await loadGame(game);
  const called = byAddress(names.methods.values());
  const starts = Uint32Array.from(called.keys()).sort();
  const disassembler = isListing ? "" : await findDisassembler();
  const lines: Array<string> = [];

  const showFields = (pattern: RegExp): void => {
    for (let index = 0; index < names.classCount; index++) {
      const name = names.className(index);
      if (!pattern.test(name)) continue;
      const namespace = names.namespaceOf(index);
      lines.push("", `class ${name}${namespace === "" ? "" : ` in ${namespace}`}`);
      for (const { offset, type, name: field, isStatic, isConstant } of names.fieldsOf(index))
        lines.push(
          `  +${offset < 0 ? `-${hex(-offset)}` : hex(offset)} ${type} ${field} ${isStatic ? "static" : ""}${isConstant ? "const" : ""}`,
        );
    }
  };

  const disassemble = async (address: number): Promise<ReadonlyArray<string>> => {
    const next = starts.find((start) => start > address) ?? address + LAST;
    const range = [
      `--start-address=${hex(address)}`,
      `--stop-address=${hex(Math.min(next, address + LONGEST))}`,
    ];
    const text =
      await Bun.$`${disassembler} -d --no-show-raw-insn --no-leading-addr ${range} ${GAMES[game].program}`
        .quiet()
        .text();
    const explain = annotate(program, names, called);
    let place = address;
    return text.split("\n").flatMap((line) => {
      const [, operation, rest] = INSTRUCTION.exec(line) ?? [];
      if (operation === undefined || rest === undefined || line.includes("file format")) return [];
      const operands = (rest.split(/\/\/|[;<]/)[0] ?? "").trim();
      const note = explain(operation, operands);
      const start = `${place.toString(16).padStart(8, "0")}  ${operation.padEnd(6)} ${operands.padEnd(44)} `;
      place += 4;
      if (isBrief && note === undefined) return [];
      return [note === undefined ? start : `${start}; ${note}`];
    });
  };

  for (const text of patterns) {
    if (text.startsWith("class:")) {
      showFields(new RegExp(text.slice("class:".length)));
      continue;
    }
    const pattern = new RegExp(text);
    for (const [index, { name, address }] of names.methods) {
      if (!pattern.test(name)) continue;
      lines.push("", `### ${name}  ${names.signatureOf(index)}  @${hex(address)}`);
      if (address !== 0 && !isListing) lines.push(...(await disassemble(address)));
    }
  }
  await Bun.write(Bun.stdout, `${lines.join("\n")}\n`);
};

/** Lists every method that directly calls the ones that match. */
export const showCallers = async (game: Game, patterns: ReadonlyArray<string>): Promise<void> => {
  const { program, names } = await loadGame(game);
  const all = byAddress(names.methods.values());
  const starts = Uint32Array.from(all.keys()).sort();
  const expressions = patterns.map((pattern) => new RegExp(pattern));
  const targets = new Map(
    [...names.methods.values()]
      .filter(({ address, name }) => address !== 0 && expressions.some((one) => one.test(name)))
      .map(({ address, name }) => [address, name]),
  );
  const callerAt = (address: number): string | undefined => {
    let [low, high] = [0, starts.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((starts[middle] ?? 0) <= address) low = middle + 1;
      else high = middle;
    }
    return all.get(starts[low - 1] ?? 0);
  };

  const found = new Set<string>();
  for (const { address, offset, size } of program.sections.filter(({ isCode }) => isCode)) {
    const { bytes } = program;
    for (let at = 0; at + 4 <= size; at += 4) {
      const instruction = bytes.readUInt32LE(offset + at);
      // B and BL are the same apart from the top bit, and the last call of a method often uses B
      if ((instruction & 0x7c000000) !== 0x14000000) continue;
      // 26 bits with a sign, in steps of four bytes
      const target = targets.get(address + at + ((instruction << 6) >> 4));
      const caller = target === undefined ? undefined : callerAt(address + at);
      if (caller !== undefined && caller !== target) found.add(`${target}  <-  ${caller}`);
    }
  }
  await Bun.write(
    Bun.stdout,
    [...found].toSorted().map((line) => `${line}\n`),
  );
};
