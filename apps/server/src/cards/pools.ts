import type { GameCatalog } from "@sslo/content/catalog";
import type { ScheduledTheme } from "@sslo/content/GameContent";
import { startOfDay } from "@sslo/content/koreanDays";
import type { CardPool } from "@sslo/content/prizes";
import type { Card } from "../catalog/Catalog.ts";

/** Themes on the schedule that were not on sale yet. Packs with all limited themes leave them out until then. */
const upcomingThemes = (
  { releases }: GameCatalog,
  schedule: ReadonlyArray<ScheduledTheme>,
  now: number,
): ReadonlySet<number> => {
  const hasStarted = Map.groupBy(schedule, ({ startsOn }) => startOfDay(startsOn) <= now);
  const started = new Set(hasStarted.get(true)?.map(({ release }) => release));
  const upcoming = new Set(hasStarted.get(false)?.map(({ release }) => release));
  return new Set(
    releases
      .filter(({ id }) => upcoming.has(id) && !started.has(id))
      .flatMap(({ themes }) => themes.map(({ code }) => code)),
  );
};

/** The numbers a person has in the groups they are a member of. */
const membersOf = ({ groups }: GameCatalog, artist: number): ReadonlySet<number> =>
  new Set(
    groups.flatMap(({ members }) =>
      members.filter((member) => member.artist === artist).map(({ code }) => code),
    ),
  );

/** Finds out which cards a pool has. The catalog is the one that the player's game knows. */
export const poolFilter = (
  pool: CardPool,
  catalog: GameCatalog,
  schedule: ReadonlyArray<ScheduledTheme>,
  now: number,
): ((card: Card) => boolean) => {
  switch (pool.kind) {
    case "regular":
      return (card) => card.percentage > 0;
    case "limited": {
      const upcoming = upcomingThemes(catalog, schedule, now);
      return (card) => card.percentage === 0 && !upcoming.has(card.theme);
    }
    case "theme": {
      const members = pool.artist === null ? undefined : membersOf(catalog, pool.artist);
      return (card) => card.theme === pool.theme && members?.has(card.artistID) !== false;
    }
    case "group":
      return (card) => card.percentage > 0 && card.groupID === pool.group;
    case "artist": {
      const members = membersOf(catalog, pool.artist);
      return (card) => card.percentage > 0 && members.has(card.artistID);
    }
  }
};
