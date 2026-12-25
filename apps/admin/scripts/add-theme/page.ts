/** Runs inside a page of the admin panel, as add-album/page.ts does. */
import { formOf } from "@/lib/forms";
import { $addTheme, $fetchContent, $moveTheme } from "@/lib/functions/content";
import { $fetchNews, $saveNews } from "@/lib/functions/news";
import {
  $changeTheme,
  $createTheme,
  $fetchThemes,
  $putCard,
  $putShopPictures,
} from "@/lib/functions/themes";
import { cardPictures, ownNamePicture, prismPictures, shopPictures } from "@/lib/pictures";
import { uploadPicture } from "@/lib/uploads";
import { addDays } from "@sslo/content/koreanDays";
import {
  checkCard,
  checkDatabase,
  findGroup,
  finish,
  type Group,
  type Read,
  reader,
  saved,
  saveEdges,
} from "../page-tools";
import { filesOf, type LimitedTheme } from "./theme";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
};
type Paths = ReturnType<typeof filesOf>;

/** Returns the number of the theme. */
const saveLook = async ({ name }: LimitedTheme, group: Group, paths: Paths, read: Read) => {
  const about = {
    name,
    group: `${group.code}`,
    edges: `${await saveEdges(name, paths.border, read)}`,
    smallName: await ownNamePicture("smallName", await read(paths.onCards)),
    largeName: await ownNamePicture("largeName", await read(paths.belowDecks)),
  };
  const before = group.themes.find((theme) => theme.name === name);
  if (before === undefined) return $createTheme({ data: formOf({ kind: "limited", ...about }) });
  if (!before.isLimited) throw new Error(`${name} is a regular theme, which cannot be changed`);
  saved(await $changeTheme({ data: formOf({ code: `${before.code}`, ...about }) }), "the theme");
  return before.code;
};

/** The portraits and the grey cards belong to the album, so they stay as they are. */
const saveCards = async (
  code: number,
  theme: LimitedTheme,
  group: Group,
  paths: Paths,
  read: Read,
) => {
  for (const [index, path] of paths.cards.entries()) {
    const member =
      theme.artists.length === 1
        ? group.members[index]
        : group.members.find(({ name }) => name === theme.artists[index]);
    if (member === undefined) throw new Error(`nobody in the group belongs to ${path}`);
    const photo = await read(path);
    await checkCard(photo, path);
    const cards = {
      theme: `${code}`,
      member: `${member.code}`,
      normal: await cardPictures(photo),
      prism: await prismPictures(photo),
    };
    saved(await $putCard({ data: formOf(cards) }), path);
  }
};

/** Puts it on sale. Other first days are another sale, such as the one of the next year. */
const schedule = async (code: number, { days }: LimitedTheme) => {
  const release = (await $fetchThemes()).find(({ themes }) =>
    themes.some((theme) => theme.code === code),
  );
  if (release === undefined) throw new Error("the new theme is missing");
  if (release.needsShopPictures) {
    const pictures = await shopPictures(release.pictures);
    await $putShopPictures({ data: formOf({ release: `${release.id}`, ...pictures }) });
  }
  const dates = { startsOn: days.first, endsOn: addDays(days.last, 1) };
  const { draft } = await $fetchContent();
  const planned = draft.themes.find(
    (sale) => sale.release === release.id && sale.startsOn === dates.startsOn,
  );
  if (planned === undefined)
    saved(await $addTheme({ data: { release: release.id, dates } }), "the schedule");
  else if (planned.endsOn !== dates.endsOn)
    saved(await $moveTheme({ data: { id: planned.id, dates } }), "the schedule");
  return dates;
};

export const addTheme = async (
  theme: LimitedTheme,
  { repository, folder, isPublishing }: Options,
) => {
  await checkDatabase();
  const read = reader(repository);
  const paths = filesOf(folder, theme);
  const group = await findGroup(theme.album);
  if (group === undefined) throw new Error(`add the album ${theme.album} first`);

  const code = await saveLook(theme, group, paths, read);
  await saveCards(code, theme, group, paths, read);
  console.info(`Theme ${theme.name}: ${paths.cards.length} cards, each also as a prism card`);
  const { startsOn, endsOn } = await schedule(code, theme);
  console.info(`On sale from ${startsOn} until midnight after ${theme.days.last}, in Korea`);

  if (paths.banner !== undefined) {
    const picture = await uploadPicture("newsBanner", await read(paths.banner));
    if (picture === null) throw new Error(`the game cannot show ${paths.banner}`);
    const before = (await $fetchNews()).find(({ name }) => name === theme.name);
    const design = {
      name: theme.name,
      picture,
      eventPicture: null,
      language: "all",
      link: { kind: "shop", tab: "limited_packs" },
      times: { kind: "dates", startsAt: `${startsOn}T00:00`, endsAt: `${endsOn}T00:00` },
    } as const;
    saved(await $saveNews({ data: { code: before?.code ?? null, design } }), "the banner");
    console.info("A banner in the lobby opens its packs on these days");
  }
  await finish([theme.name], isPublishing);
};
