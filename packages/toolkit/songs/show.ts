import { BOARDS, type Level, LEVELS } from "@sslo/beatmaps/chart";
/** Prints what is in the .seq file of a beatmap, original or ours. */
import { decodeSeq } from "@sslo/beatmaps/seq";

/** Where a file says how long the song is. */
const SECONDS_AT = 8;
const FIRST = 5;

const levelOf = (type: number): Level | undefined =>
  LEVELS.find((level) => BOARDS[level].type === type);

export const showBeatmap = async (file: string): Promise<string> => {
  const bytes = await Bun.file(file).bytes();
  const { type, tempos, audioName, events } = decodeSeq(bytes);
  const seconds = new DataView(bytes.buffer).getFloat64(SECONDS_AT, true);
  const channels = [...Map.groupBy(events, ({ channel }) => channel)]
    .toSorted(([one], [other]) => one - other)
    .map(([channel, own]) => `${channel}: ${own.length}`);
  return [
    `${levelOf(type) ?? "unknown"} (${type}), ${seconds.toFixed(2)} seconds, for ${audioName}`,
    `Tempo: ${tempos.map(({ bpm, ticks }) => `${bpm} BPM for ${ticks} ticks`).join(", then ")}`,
    `${events.length} events on channels ${channels.join(", ")}`,
    ...events
      .slice(0, FIRST)
      .map(
        ({ tick, channel, object, property }) =>
          `  tick ${tick}, channel ${channel}, object ${object}, property ${property}`,
      ),
  ].join("\n");
};
