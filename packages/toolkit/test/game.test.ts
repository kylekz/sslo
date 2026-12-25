import { Schema } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZipEntry } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changeAddresses } from "../game/addresses.ts";
import { ANDROID_CODE, changeCode } from "../game/code.ts";
import { CORRECTIONS } from "../game/corrections.ts";
import {
  cdnPath,
  decryptTable,
  downloadsOf,
  encryptTable,
  moveCdn,
  parseRows,
  type Row,
} from "../game/tables.ts";
import { changeZip, readEntry, withZip } from "../game/zip.ts";

const CDN = "http://d3exy8s96shf22.cloudfront.net";
const SERVER = "http://10.0.2.2:8080";

describe("tables", () => {
  it("keep numbers the way they were written", () => {
    const table = '[{"code":1,"cardRotation":2.0,"price":4400.50,"name":"7.0"}]';
    expect(JSON.stringify(parseRows(table))).toBe(table);
  });

  it("can be read again after encrypting them", () => {
    const key = "0123456789abcdef0123456789abcdef";
    expect(decryptTable(key, encryptTable(key, '[{"name":"이달의 소녀"}]'))).toBe(
      '[{"name":"이달의 소녀"}]',
    );
  });

  it("lead to the downloads the client asks for", () => {
    const rows = parseRows(`[{"code":5,"productImage":"${CDN}/shop/a.png?v=2","link":null}]`);
    expect(downloadsOf("dcs", rows)).toEqual([
      {
        category: "dcs.productImage",
        url: `${CDN}/shop/a_enUS.png?v=2`,
        cacheName: "asodhsg/wehgswoi/uybhjsdhsvb/5_en.i.bytes",
      },
      {
        category: "dcs.productImage",
        url: `${CDN}/shop/a_koKR.png?v=2`,
        cacheName: "asodhsg/wehgswoi/uybhjsdhsvb/5_ko.i.bytes",
      },
    ]);
  });

  it("only move addresses on the original CDN", () => {
    expect(moveCdn(`${CDN}/a.png and https://example.com/b.png`, `${SERVER}/cdn`)).toBe(
      `${SERVER}/cdn/a.png and https://example.com/b.png`,
    );
    expect(cdnPath(`${CDN}/images/a%20b.png?v=3`)).toBe("/images/a b.png");
  });

  it("repeat the last year of the calendar under new codes", () => {
    const extend = CORRECTIONS.find(({ table }) => table === "acd")?.correction;
    const rows = extend?.([
      { code: 1, year: 2023 },
      { code: 2, year: 2024 },
    ]);
    expect(rows?.map(({ code, year }) => [code, year])).toEqual([
      [1, 2023],
      [2, 2024],
      ...[2025, 2026, 2027, 2028, 2029, 2030].map((year, index) => [index + 3, year]),
    ]);
  });

  it("go on with the last month and the last season of the records", () => {
    const extend = (name: string, rows: ReadonlyArray<Row>) =>
      CORRECTIONS.find(({ table }) => table === name)
        ?.correction(rows)
        .slice(rows.length) ?? [];
    const korea = (time: number) => new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 23);
    const datesOf = ({ startAt, endAt }: Row) =>
      `${korea(Number(startAt))} to ${korea(Number(endAt))}`;

    const months = extend("mrc", [
      { code: 1, startAt: 1000, quantity2: 5 },
      { code: 2, startAt: 2000, quantity2: 20 },
      { code: 3, startAt: 2000, quantity2: 40 },
    ]);
    // December 2026 and four years
    expect(months).toHaveLength(2 * (1 + 4 * 12));
    expect(months.slice(0, 3).map(({ code, quantity2 }) => [code, quantity2])).toEqual([
      [4, 20],
      [5, 40],
      [6, 20],
    ]);
    expect([months.at(0), months.at(2), months.at(-1)].map((row) => row && datesOf(row))).toEqual([
      "2026-12-01T00:00:00.000 to 2026-12-31T23:59:59.999",
      "2027-01-01T00:00:00.000 to 2027-01-31T23:59:59.999",
      "2030-12-01T00:00:00.000 to 2030-12-31T23:59:59.999",
    ]);

    // The original skipped a code, so it cannot be used as the number of the season
    const seasons = extend("wrc", [{ code: 7, seasonCode: 6, startAt: 1000 }]);
    expect(seasons.map(({ code, seasonCode }) => [code, seasonCode])).toEqual(
      Array.from({ length: 17 }, (_, index) => [8 + index, 7 + index]),
    );
    expect(seasons.slice(0, 2).map((row) => datesOf(row))).toEqual([
      "2026-10-01T00:00:00.000 to 2026-12-31T23:59:59.999",
      "2027-01-01T00:00:00.000 to 2027-03-31T23:59:59.999",
    ]);
  });
});

describe("the game", () => {
  it("gets addresses of the same length", () => {
    const original = "https://oauth.dalcomsoft.net/v1/";
    const data = Buffer.from(`[${original}]`);
    expect(changeAddresses(SERVER).change(data)).toBe(true);
    expect(data.toString()).toMatch(/^\[http:\/\/10\.0\.2\.2:8080\/id_+\/\]$/);
    expect(data).toHaveLength(original.length + 2);
  });

  it("refuses a server whose address is too long", () => {
    expect(() => changeAddresses("https://a-long-name.example.com")).toThrow("too long");
  });

  it("notices when an address was nowhere", () => {
    expect(() => changeAddresses(SERVER).finish()).toThrow("Addresses not found");
  });

  it("is not changed if the code is another version", () => {
    const options = { server: SERVER, isSkippingTutorial: false };
    expect(() => changeCode(Buffer.alloc(64), ANDROID_CODE, options)).toThrow("3.12.4");
  });
});

describe("packages", () => {
  let folder = "";
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "sslo-test-"));
  });
  afterAll(() => rm(folder, { recursive: true }));

  it("keep what is not changed, and how each file is stored", async () => {
    const [source, target] = [join(folder, "a.zip"), join(folder, "b.zip")];
    await Bun.write(source, new Bun.Archive({}, { format: "zip" }));
    const text = Buffer.from("text ".repeat(100));
    const added = await Promise.all([
      ZipEntry.create("stored.bin", text, { method: "store", mode: 0o755 }),
      ZipEntry.create("packed.txt", text),
      ZipEntry.create("changed.bin", text, { method: "store" }),
      ZipEntry.create("dropped.txt", text),
    ]);
    await changeZip(source, target, async () => "keep", added);
    await changeZip(target, source, async (name) => {
      if (name === "dropped.txt") return "drop";
      return name === "changed.bin" ? Buffer.from("new") : "keep";
    });
    await withZip(source, async (zip) => {
      const entries = [...zip.valuesSync()].map(({ name, compressed, mode }) => ({
        name,
        compressed,
        mode,
      }));
      expect(entries).toEqual([
        { name: "stored.bin", compressed: false, mode: 0o755 },
        { name: "packed.txt", compressed: true, mode: 0o644 },
        { name: "changed.bin", compressed: false, mode: 0o644 },
      ]);
      expect((await readEntry(zip, "changed.bin")).toString()).toBe("new");
      expect((await readEntry(zip, "stored.bin")).equals(text)).toBe(true);
    });
  });
});

describe("our beatmaps", () => {
  it("say which part of the song they belong to", async () => {
    const songs = join(import.meta.dirname, "../../../custom/songs");
    const Song = Schema.fromJsonString(
      Schema.Struct({ bpm: Schema.Finite, start: Schema.Finite, bars: Schema.Int }),
    );
    for await (const path of new Bun.Glob("*/song.json").scan({ cwd: songs, absolute: true }))
      expect(Schema.decodeUnknownSync(Song)(await Bun.file(path).text()).bars).toBeGreaterThan(20);
  });
});
