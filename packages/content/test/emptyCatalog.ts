import type { GameCatalog } from "../src/catalog.ts";
import { ORIGINAL_MISSIONS } from "../src/regularMissions.ts";

/** For tests that are only about a part of it. */
export const EMPTY_CATALOG: GameCatalog = {
  artists: [],
  groups: [],
  edges: [],
  releases: [],
  songs: [],
  events: [],
  missions: ORIGINAL_MISSIONS,
  wallpapers: [],
  profileSets: [],
  artistPacks: [],
  bundles: [],
  news: [],
};
