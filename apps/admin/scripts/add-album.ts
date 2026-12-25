/** Brings albums from custom/ into the admin panel, or up to date there. */
import { Album, filesOf } from "./add-album/album";
import { readDescription, REPOSITORY, runInPanel } from "./in-panel";

export interface AddOptions {
  readonly isPublishing: boolean;
  readonly isReplacingSongs: boolean;
}

const readAlbum = (folder: string): Promise<Album> =>
  readDescription({ folder, file: "album.json" }, Album, (album) => {
    const { members, songs, ...pictures } = filesOf(folder, album);
    return [...Object.values(pictures), ...[...members, ...songs].flatMap(Object.values)];
  });

/** Publishes after the last one, so that players do not get the texts of the game again for each album. */
export const addAlbums = async (
  folders: ReadonlyArray<string>,
  { isPublishing, isReplacingSongs }: AddOptions,
): Promise<void> => {
  // Reads all of them first, so that a missing file does not stop the work halfway
  const albums = await Promise.all(folders.map(readAlbum));
  await runInPanel(
    albums.map((album, index) => {
      const options = {
        repository: REPOSITORY,
        folder: folders[index],
        isPublishing: isPublishing && index === albums.length - 1,
        isReplacingSongs,
      };
      return `return import("/scripts/add-album/page.ts").then((page) => page.addAlbum(${JSON.stringify(album)}, ${JSON.stringify(options)}));`;
    }),
  );
};
