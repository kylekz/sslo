import { formOf } from "@/lib/forms";
import { type Chart, type Level, LEVELS, toSeq } from "@sslo/beatmaps/chart";
import { readChart } from "@sslo/beatmaps/recording";
import { encodeSeq } from "@sslo/beatmaps/seq";
import type { SongDetails } from "@sslo/content/catalog";
import type { SongFile } from "@sslo/content/songFiles";

export type Charts = Readonly<Record<Level, Chart>>;

/** How `sslo song make` and the original game name the files of a song. The preview has to come before the audio. */
const ENDINGS: ReadonlyArray<readonly [file: SongFile, ending: RegExp, name: string]> = [
  ["preview", /_preview\.ogg$/i, "the preview"],
  ["audio", /\.ogg$/i, "the audio"],
  ["easy", /(_4|^easy)\.seq$/i, "the easy beatmap"],
  ["normal", /(_7|^normal)\.seq$/i, "the normal beatmap"],
  ["hard", /(_13|^hard)\.seq$/i, "the hard beatmap"],
];

/** Finds out which file is which by their names, and which ones are missing. Other files are left out. */
export const sortFiles = (files: Iterable<File>) => {
  const found = new Map<SongFile, File>();
  for (const file of files) {
    const [kind] = ENDINGS.find(([, ending]) => ending.test(file.name)) ?? [];
    if (kind !== undefined) found.set(kind, file);
  }
  return {
    found,
    missing: ENDINGS.filter(([kind]) => !found.has(kind)).map(([, , name]) => name),
  };
};

const fetchBytes = async (path: string): Promise<ArrayBuffer> => {
  const response = await fetch(encodeURI(`/recordings${path}`));
  if (!response.ok) throw new Error(`cannot load ${path}`);
  return response.arrayBuffer();
};

/** Loads a song for the editor. Without charts, they are of a kind that the editor cannot change. */
export const loadRecording = async (files: Pick<SongDetails, "audio" | Level>) => {
  const [audio, ...bytes] = await Promise.all(
    [files.audio, ...LEVELS.map((level) => files[level])].map(fetchBytes),
  );
  if (audio === undefined) throw new Error("there is no audio");
  const [easy, normal, hard] = LEVELS.map((level, index) =>
    readChart(new Uint8Array(bytes[index] ?? new ArrayBuffer()), level),
  );
  const charts: Charts | undefined = easy && normal && hard && { easy, normal, hard };
  return { audio, charts };
};

const chartFile = (chart: Chart): File =>
  new File([new Uint8Array(encodeSeq(toSeq(chart)))], `${chart.level}.seq`);

export const chartsForm = (code: number, charts: Charts): FormData =>
  formOf({
    code: `${code}`,
    easy: chartFile(charts.easy),
    normal: chartFile(charts.normal),
    hard: chartFile(charts.hard),
  });
