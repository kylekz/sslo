/** Brings wallpapers for the lobby and their offers from custom/ into the admin panel, or up to date there. */
import { pictureOf, WallpaperCollection } from "./add-wallpapers/wallpapers";
import { readDescription, REPOSITORY, runInPanel } from "./in-panel";

export const addWallpapers = async (
  folder: string,
  { isPublishing }: { readonly isPublishing: boolean },
): Promise<void> => {
  const collection = await readDescription(
    { folder, file: "wallpapers.json" },
    WallpaperCollection,
    ({ wallpapers }) => wallpapers.map((wallpaper) => pictureOf(folder, wallpaper)),
  );
  const options = { repository: REPOSITORY, folder, isPublishing };
  await runInPanel([
    `return import("/scripts/add-wallpapers/page.ts").then((page) => page.addWallpapers(${JSON.stringify(collection)}, ${JSON.stringify(options)}));`,
  ]);
};
