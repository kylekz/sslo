import type { GameCatalog } from "@sslo/content/catalog";
import type { Song } from "../catalog/Catalog.ts";

/** A song as one publication has it. */
export type LiveSong = Song & { readonly seconds: number; readonly isHidden: boolean };

/** The same for all songs of the original game. The client counts stars by them too, from its own table. */
export const STAR_LIMITS = { threeStarMaxMiss: 0, twoStarMaxMiss: 5 };

/** Puts the songs of a publication together. What the panel did not change comes from the game's files. */
export const liveSongs = (
  { songs }: GameCatalog,
  originals: ReadonlyMap<number, Song>,
  lengths: ReadonlyMap<number, { readonly seconds: number }>,
): ReadonlyMap<number, LiveSong> =>
  new Map(
    songs.flatMap(({ code, group, isHidden, details }) => {
      const original = originals.get(code);
      if (details !== null) {
        const song = {
          ...STAR_LIMITS,
          code,
          groupData: group,
          easyPatternCount: details.easyNotes,
          normalPatternCount: details.normalNotes,
          hardPatternCount: details.hardNotes,
          seconds: details.seconds,
          isHidden,
        };
        return [[code, song] as const];
      }
      const seconds = lengths.get(code)?.seconds ?? 0;
      return original === undefined
        ? []
        : [[code, { ...original, groupData: group, seconds, isHidden }] as const];
    }),
  );
