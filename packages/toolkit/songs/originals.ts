import type { Level } from "@sslo/beatmaps/chart";
/** Finds the songs of the original game in work/, which the toolkit's assets command fills. */
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../../..");

/** The columns of the music table that we read. */
interface SongRow {
  readonly code: number;
  readonly localeName: number;
  readonly sound: string;
  readonly seqEasy: string;
  readonly seqNormal: string;
  readonly seqHard: string;
}

interface TextRow {
  readonly code: number;
  readonly enUS: string | null;
}

export interface Original {
  readonly code: number;
  /** The same for all versions of a song, such as [Verse 1] and [Verse 2]. */
  readonly title: string;
  readonly audio: string;
  readonly charts: Readonly<Record<Level, string>>;
}

/** Songs that the fan build added, with charts the original studio did not make. */
const FAN_MADE = new Set([22001, 23001, 23002, 24001, 24002]);

const readJson = async <A>(path: string): Promise<A> => Bun.file(join(ROOT, "work", path)).json();

const titleOf = (text: string): string =>
  text
    .replace(/\[.*?\]|\(Acoustic Mix\)/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

export const readOriginals = async (): Promise<ReadonlyArray<Original>> => {
  const rows = await readJson<ReadonlyArray<SongRow>>("catalog/msd.json");
  const texts = await readJson<ReadonlyArray<TextRow>>("catalog/lcd.json");
  const index = await readJson<Readonly<Record<string, string>>>("cdn/index.json");
  const names = new Map(texts.map(({ code, enUS }) => [code, enUS]));
  const fileOf = (url: string): string => {
    const path = decodeURI(new URL(url).pathname).replace(/^\/cdn/, "");
    const file = index[path];
    if (file === undefined) throw new Error(`there is no file for ${path}`);
    return join(ROOT, file);
  };
  return rows.map((row) => ({
    code: row.code,
    title: titleOf(names.get(row.localeName) ?? `${row.code}`),
    audio: fileOf(row.sound),
    charts: {
      easy: fileOf(row.seqEasy),
      normal: fileOf(row.seqNormal),
      hard: fileOf(row.seqHard),
    },
  }));
};

export const isFanMade = ({ code }: Original): boolean => FAN_MADE.has(code);
