import { type GameCatalog, themesIn } from "./catalog.ts";
import type {
  CardScope,
  EventMission,
  MissionLink,
  PassMission,
  RegularMission,
  SongScope,
} from "./missions.ts";
import type { CardPool, Prize } from "./prizes.ts";

type Goal = EventMission["goal"] | PassMission["goal"] | RegularMission["goal"];

/**
 * Finds out whether players could finish a mission and get a reward, because everything they name is in the game.
 * Hidden songs are not in the list, so nobody can play them.
 */
export const availabilityIn = (
  catalog: Pick<GameCatalog, "groups" | "releases" | "songs" | "wallpapers" | "profileSets">,
) => {
  const songs = new Set(catalog.songs.flatMap(({ code, isHidden }) => (isHidden ? [] : [code])));
  const groups = new Set(catalog.groups.map(({ code }) => code));
  const members = catalog.groups.flatMap((group) => group.members);
  const artistOf = new Map(members.map(({ code, artist }) => [code, artist]));
  const themes = new Map(themesIn(catalog).map((theme) => [theme.code, theme]));
  /** Without the ones that everyone has, which would only be diamonds. */
  const wallpapers = new Set(
    catalog.wallpapers.flatMap(({ code, access }) => (access.kind === "free" ? [] : [code])),
  );
  const profileSets = new Set(catalog.profileSets.map(({ code }) => code));
  /** The members with cards of an album in some theme. */
  const inGroup = new Map(
    catalog.groups.map(({ code }) => [
      code,
      new Set(
        [...themes.values()]
          .filter(({ group }) => group === code)
          .flatMap(({ cards }) => cards.map(({ member }) => member)),
      ),
    ]),
  );
  const inTheme = (theme: number) => themes.get(theme)?.cards.map(({ member }) => member);

  const hasSongs = (scope: SongScope): boolean => {
    switch (scope.kind) {
      case "any":
        return true;
      case "group":
        return groups.has(scope.group);
      case "song":
        return songs.has(scope.song);
    }
  };
  const hasCards = (scope: CardScope): boolean => {
    switch (scope.kind) {
      case "any":
        return true;
      case "artist":
        return members.some(({ artist }) => artist === scope.artist);
      case "group":
        return scope.member === null
          ? groups.has(scope.group)
          : inGroup.get(scope.group)?.has(scope.member) === true;
      case "theme": {
        const found = inTheme(scope.theme);
        return found !== undefined && (scope.member === null || found.includes(scope.member));
      }
    }
  };
  const hasGoal = (goal: Goal): boolean => {
    switch (goal.kind) {
      case "songs":
        return goal.songs.kind === "group_of_the_day" || goal.songs.kind === "song_of_the_day"
          ? true
          : hasSongs(goal.songs);
      case "cards":
        return hasCards(goal.cards);
      case "power_ups":
        return goal.group === null || groups.has(goal.group);
      default:
        return true;
    }
  };
  const hasPool = (pool: CardPool): boolean => {
    switch (pool.kind) {
      case "regular":
      case "limited":
        return true;
      case "group":
        return groups.has(pool.group);
      case "artist":
        return members.some(({ artist }) => artist === pool.artist);
      case "theme": {
        const found = inTheme(pool.theme);
        return (
          found !== undefined &&
          (pool.artist === null || found.some((member) => artistOf.get(member) === pool.artist))
        );
      }
    }
  };
  const hasPrize = (prize: Prize): boolean => {
    switch (prize.kind) {
      case "single_cards":
      case "pack":
        return hasPool(prize.pool);
      case "background":
        return wallpapers.has(prize.code);
      case "profile_set":
        return profileSets.has(prize.code);
      case "box":
        return prize.options.every((option) => hasPrize(option.prize));
      default:
        return true;
    }
  };
  const hasLink = (link: MissionLink | null): boolean =>
    link?.kind !== "songs" || hasSongs(link.songs);

  return {
    /** What to do, and where "Go" leads. */
    isPossible: ({ goal, link }: { readonly goal: Goal; readonly link: MissionLink | null }) =>
      hasGoal(goal) && hasLink(link),
    hasPrize,
    hasSongs,
  };
};
