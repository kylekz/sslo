/** Runs inside a page of the admin panel, as add-album/page.ts does. */
import { $fetchStoreItems, $saveBundle, $saveWallpaper } from "@/lib/functions/store";
import { bundlePicture, withPicture } from "@/lib/pictures";
import { type UploadedKind, uploadPicture } from "@/lib/uploads";
import { checkDatabase, finish, type Read, reader, saved } from "../page-tools";
import { pictureOf, type WallpaperCollection } from "./wallpapers";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
};

const upload = async (kind: UploadedKind, picture: File, what: string): Promise<string> => {
  const path = await uploadPicture(kind, picture);
  if (path === null) throw new Error(`the game cannot show ${what}`);
  return path;
};

const readSquare = async (path: string, read: Read): Promise<File> => {
  const picture = await read(path);
  await withPicture(picture, async ({ width, height }) => {
    if (width !== height) throw new Error(`${path} is ${width} × ${height}, but has to be square`);
  });
  return picture;
};

type Store = Awaited<ReturnType<typeof $fetchStoreItems>>;
type Named = Pick<WallpaperCollection["wallpapers"][number], "name" | "album">;

const groupOf = ({ groups }: Store, { album }: Named): number => {
  const group = groups.find(({ name }) => name === album);
  if (group === undefined) throw new Error(`add the album ${album} first`);
  return group.code;
};

/** Wallpapers of two albums can have the same name, as the original ones of a member do. */
const findWallpaper = (store: Store, wallpaper: Named) => {
  const group = groupOf(store, wallpaper);
  return store.wallpapers.find((one) => one.name === wallpaper.name && one.group === group);
};

/** One after the other, because each new one gets the next number. */
const saveWallpapers = async (
  { wallpapers }: WallpaperCollection,
  { repository, folder }: Options,
) => {
  const read = reader(repository);
  const store = await $fetchStoreItems();
  for (const wallpaper of wallpapers) {
    const { name, access } = wallpaper;
    const group = groupOf(store, wallpaper);
    const path = pictureOf(folder, wallpaper);
    const picture = await readSquare(path, read);
    const small = await upload("smallWallpaper", picture, path);
    const large = await upload("largeWallpaper", picture, path);
    const code = findWallpaper(store, wallpaper)?.code ?? null;
    const design = { name, group, small, large, access };
    saved(await $saveWallpaper({ data: { code, design } }), name);
  }
  console.info(`${wallpapers.length} wallpapers`);
};

const saveOffers = async ({ wallpapers, offers }: WallpaperCollection) => {
  const store = await $fetchStoreItems();
  for (const { wallpapers: names, ...about } of offers) {
    const contents = names.map((name) => {
      const wallpaper = wallpapers.find((one) => one.name === name);
      const found = wallpaper && findWallpaper(store, wallpaper);
      if (found === undefined) throw new Error(`the new wallpaper ${name} is missing`);
      return found;
    });
    const what = about.name.english;
    const design = {
      ...about,
      picture: await upload("shopPack", await bundlePicture(contents[0]?.picture, []), what),
      contents: contents.map(({ code }) => ({ kind: "background", code }) as const),
    };
    const code = store.bundles.find((bundle) => bundle.name.english === what)?.code ?? null;
    saved(await $saveBundle({ data: { code, design } }), what);
    console.info(`Offer ${what}: ${contents.length} wallpapers`);
  }
};

export const addWallpapers = async (collection: WallpaperCollection, options: Options) => {
  await checkDatabase();
  await saveWallpapers(collection, options);
  await saveOffers(collection);
  const names = [
    ...collection.wallpapers.map(({ name }) => name),
    ...collection.offers.map(({ name }) => name.english),
  ];
  await finish(names, options.isPublishing);
};
