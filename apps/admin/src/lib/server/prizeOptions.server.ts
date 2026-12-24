import type { GameCatalog } from "@sslo/content/catalog";

export const named = ({ code, name }: { readonly code: number; readonly name: string }) => ({
  code,
  name,
});

/** The wallpapers and sets of profile pictures that a prize can be, with the newest first. */
export const collectiblesIn = ({
  wallpapers,
  profileSets,
}: Pick<GameCatalog, "wallpapers" | "profileSets">) => ({
  // Nobody would get anything new with the ones that are free
  backgrounds: wallpapers
    .filter(({ access }) => access.kind !== "free")
    .map(named)
    .toReversed(),
  profileSets: profileSets.map(named).toReversed(),
});
