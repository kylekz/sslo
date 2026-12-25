/** Runs inside a page of the admin panel, so it draws pictures and saves them as if someone clicked through the panel. */
import { albumLook, textColourOn } from "@/lib/album-look";
import { type Fields, formOf } from "@/lib/forms";
import {
  $changeGroup,
  $createGroup,
  $fetchArtists,
  $putMemberPictures,
} from "@/lib/functions/groups";
import {
  $changeSong,
  $createSong,
  $fetchSong,
  $fetchSongs,
  $putAlbumLook,
  $putRecording,
} from "@/lib/functions/songs";
import {
  $changeTheme,
  $createTheme,
  $fetchTheme,
  $putCard,
  $releaseTheme,
} from "@/lib/functions/themes";
import {
  backgroundPicture,
  cardPictures,
  coverPicture,
  emblemPicture,
  namePictures,
  placeholderPictures,
  portraitPicture,
  prismPictures,
  soloLetteringPictures,
} from "@/lib/pictures";
import { GENRES } from "@sslo/content/catalog";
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
import { type Album, filesOf } from "./album";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
  /** Also replaces songs that the panel already has, with everything corrected in its editor. */
  readonly isReplacingSongs: boolean;
};

type Paths = ReturnType<typeof filesOf>;

/** A single artist makes a solo group, which has three places. */
const lineupOf = async ({ artists }: Album): Promise<Fields> => {
  const people = new Map((await $fetchArtists()).map(({ name, code }) => [name, code]));
  const codes = artists.map((artist) => {
    const code = people.get(artist);
    if (code === undefined) throw new Error(`add ${artist} on the page "Artists" first`);
    return code;
  });
  if (codes.length > 1) return { kind: "group", artists: JSON.stringify(codes) };
  return {
    kind: "solo",
    artist: `${codes[0]}`,
    lettering: await soloLetteringPictures(artists[0]),
  };
};

const saveGroup = async (album: Album, paths: Paths, read: Read): Promise<Group> => {
  const cover = await read(paths.cover);
  const look = {
    name: album.name,
    emblem: await emblemPicture(await read(paths.emblem)),
    cover: await coverPicture(cover),
    background: await backgroundPicture(cover),
  };
  const existing = await findGroup(album.name);
  if (existing === undefined)
    await $createGroup({ data: formOf({ ...look, lineup: await lineupOf(album) }) });
  else
    saved(await $changeGroup({ data: formOf({ code: `${existing.code}`, ...look }) }), "the group");
  const group = await findGroup(album.name);
  if (group === undefined) throw new Error("the new group is missing");
  return group;
};

/** Returns the number of the theme. */
const saveTheme = async (name: string, group: Group, edges: number): Promise<number> => {
  const about = {
    name,
    group: `${group.code}`,
    edges: `${edges}`,
    ...(await namePictures(name, false)),
  };
  const before = group.themes.find((theme) => theme.name === name);
  if (before === undefined) return $createTheme({ data: formOf({ kind: "regular", ...about }) });
  saved(await $changeTheme({ data: formOf({ code: `${before.code}`, ...about }) }), "the theme");
  return before.code;
};

/** The cards of one member, and what stands for them while a player does not have any. */
const saveMember = async (
  theme: number,
  group: Group,
  member: Group["members"][number],
  { card, portrait }: Paths["members"][number],
  read: Read,
) => {
  const photo = await read(card);
  await checkCard(photo, card);
  const cards = {
    theme: `${theme}`,
    member: `${member.code}`,
    normal: await cardPictures(photo),
    prism: await prismPictures(photo),
  };
  saved(await $putCard({ data: formOf(cards) }), card);
  const position = member.position ?? undefined;
  const faces = {
    code: `${member.code}`,
    portrait: await portraitPicture(await read(portrait)),
    placeholder: await placeholderPictures(photo, member.artistName, group.emblem, position),
  };
  saved(await $putMemberPictures({ data: formOf(faces) }), portrait);
};

const saveLook = async (album: Album, group: Group, picture: File) => {
  const look = await albumLook(picture);
  const colour = album.colour ?? look.colour;
  const data = { ...look, group: `${group.code}`, colour, textColour: textColourOn(colour) };
  saved(await $putAlbumLook({ data: formOf(data) }), "the album picture");
};

const saveSong = async (
  { title, trackNumber, releasedOn, genre }: Album["songs"][number],
  files: Paths["songs"][number],
  group: Group,
  isReplacing: boolean,
  read: Read,
): Promise<string> => {
  const facts = {
    name: title,
    trackNumber: `${trackNumber}`,
    releasedOn,
    genre: `${GENRES.indexOf(genre)}`,
  };
  const upload = async () => ({
    audio: await read(files.audio),
    preview: await read(files.preview),
    easy: await read(files.easy),
    normal: await read(files.normal),
    hard: await read(files.hard),
  });
  // The fan build has demo versions of some songs, with that in the title
  const known = (await $fetchSongs()).find(
    (song) => song.group === group.name && song.name.replace(/ \(demo.*\)$/i, "") === title,
  );
  if (known === undefined) {
    const data = formOf({ ...facts, group: `${group.code}`, ...(await upload()) });
    saved(await $createSong({ data }), title);
    return "added";
  }
  const code = `${known.code}`;
  const { isOurs } = await $fetchSong({ data: { code: known.code } });
  if (isOurs && !isReplacing) return "left as it is in the panel";
  saved(await $putRecording({ data: formOf({ code, ...(await upload()) }) }), title);
  saved(await $changeSong({ data: formOf({ code, ...facts }) }), title);
  return "replaced";
};

export const addAlbum = async (
  album: Album,
  { repository, folder, isPublishing, isReplacingSongs }: Options,
) => {
  await checkDatabase();
  const read = reader(repository);
  const paths = filesOf(folder, album);

  const group = await saveGroup(album, paths, read);
  console.info(`Group ${group.name}: ${group.members.map(({ name }) => name).join(", ")}`);
  const edges = await saveEdges(album.theme, paths.border, read);
  const theme = await saveTheme(album.theme, group, edges);
  for (const [index, files] of paths.members.entries()) {
    const member =
      album.artists.length === 1
        ? group.members[index]
        : group.members.find(({ name }) => name === album.artists[index]);
    if (member === undefined) throw new Error(`nobody in the group belongs to ${files.card}`);
    await saveMember(theme, group, member, files, read);
  }
  if ((await $fetchTheme({ data: { code: theme } })).status === "draft")
    saved(await $releaseTheme({ data: { code: theme, isReleased: true } }), "the release");
  console.info(`Theme ${album.theme}: ${paths.members.length} cards, each also as a prism card`);

  await saveLook(album, group, await read(paths.album));
  for (const [index, song] of album.songs.entries()) {
    const files = paths.songs[index];
    if (files === undefined) throw new Error(`${song.title} has no files`);
    console.info(
      `Song ${song.title}: ${await saveSong(song, files, group, isReplacingSongs, read)}`,
    );
  }
  await finish([album.name, album.theme, ...album.songs.map(({ title }) => title)], isPublishing);
};
