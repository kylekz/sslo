/** Brings a limited theme from custom/ into the admin panel, or up to date there. */
import { filesOf, LimitedTheme } from "./add-theme/theme";
import { readDescription, REPOSITORY, runInPanel } from "./in-panel";

export const addTheme = async (
  folder: string,
  { isPublishing }: { readonly isPublishing: boolean },
): Promise<void> => {
  const theme = await readDescription({ folder, file: "theme.json" }, LimitedTheme, (described) => {
    const { cards, banner, ...pictures } = filesOf(folder, described);
    return [...Object.values(pictures), ...cards, ...(banner === undefined ? [] : [banner])];
  });
  const options = { repository: REPOSITORY, folder, isPublishing };
  await runInPanel([
    `return import("/scripts/add-theme/page.ts").then((page) => page.addTheme(${JSON.stringify(theme)}, ${JSON.stringify(options)}));`,
  ]);
};
