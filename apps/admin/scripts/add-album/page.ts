/** Runs inside a page of the admin panel, so it draws pictures and saves them as if someone clicked through the panel. */
import { albumLook, textColourOn } from "@/lib/album-look";
import { describeWaiting } from "@/lib/describe";
import { edgePictures, loadLetters, samplesOf } from "@/lib/edges";
import { type Fields, formOf } from "@/lib/forms";
import { $fetchContent, $publish } from "@/lib/functions/content";
import { $createEdges, $fetchEdges, $putEdge } from "@/lib/functions/edges";
import {
  $changeGroup,
  $createGroup,
  $fetchArtists,
  $fetchGroup,
  $fetchGroups,
  $putMemberPictures,
} from "@/lib/functions/groups";
import { $fetchAdmin } from "@/lib/functions/session";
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
  withPicture,
} from "@/lib/pictures";
import { REFUSALS } from "@/lib/refusals";
import type { ChangeResult } from "@/lib/server/forms.server";
import { GENRES, GRADE_LETTERS } from "@sslo/content/catalog";
import { PICTURE_SIZES } from "@sslo/content/pictures";
import { type Album, filesOf } from "./album";
import "@/styles/app.css";

type Options = {
  /** Where the repository is on this computer. */
  readonly repository: string;
  readonly folder: string;
  readonly isPublishing: boolean;
  /** Also replaces songs that the panel already has, with everything corrected in its editor. */
  readonly isReplacingSongs: boolean;
};

const saved = (result: ChangeResult, what: string) => {
  if (result !== "saved") throw new Error(`${what}: ${REFUSALS[result]}`);
};

/** Cards of another shape would be cut off, which is easier to see in a message than on the cards. */
const checkCard = (photo: File, path: string) =>
  withPicture(photo, async ({ width, height }) => {
    const { largeCard } = PICTURE_SIZES;
    const difference = (width / height) * (largeCard.height / largeCard.width) - 1;
    if (Math.abs(difference) > 0.02)
      throw new Error(`${path} is ${width} × ${height}, but a card has the shape 226 : 318`);
  });

const reader = (repository: string) => async (path: string) => {
  const response = await fetch(encodeURI(`/@fs${repository}/${path}`));
  // The development server answers with a page if there is no such file
  if (!response.ok || response.headers.get("content-type")?.includes("text/html") === true)
    throw new Error(`cannot read ${path}`);
  return new File([await response.blob()], path.split("/").at(-1) ?? path);
};
type Read = ReturnType<typeof reader>;
type Paths = ReturnType<typeof filesOf>;

const findGroup = async (name: string) => {
  const found = (await $fetchGroups()).find((group) => group.name === name);
  return found && (await $fetchGroup({ data: { code: found.code } }));
};
type Group = NonNullable<Awaited<ReturnType<typeof findGroup>>>;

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

/** Returns the number of the card edges, which have the name of the theme. */
const saveEdges = async (name: string, path: string, read: Read): Promise<number> => {
  const known = await $fetchEdges();
  const letters = await loadLetters(samplesOf(known));
  const drawn = await withPicture(await read(path), async (border) =>
    Promise.all(
      GRADE_LETTERS.map(
        async (grade) => [grade, await edgePictures(border, grade, letters)] as const,
      ),
    ),
  );
  const before = known.find((edges) => edges.name === name);
  if (before !== undefined) {
    for (const [grade, pictures] of drawn)
      saved(
        await $putEdge({ data: formOf({ code: `${before.code}`, grade, ...pictures }) }),
        "the card edges",
      );
    return before.code;
  }
  const data = formOf({ name, ...Object.fromEntries(drawn) });
  saved(await $createEdges({ data }), "the card edges");
  const made = (await $fetchEdges()).find((edges) => edges.name === name);
  if (made === undefined) throw new Error("the new card edges are missing");
  return made.code;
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

/** Says what would keep the album out of the next publication, and publishes it if nothing does. */
const finish = async (album: Album, isPublishing: boolean) => {
  const { waiting, version } = await $fetchContent();
  const titles = new Set([album.name, album.theme, ...album.songs.map(({ title }) => title)]);
  const problems = waiting.filter((item) => titles.has("group" in item ? item.group : item.name));
  for (const { title, reason } of problems.map(describeWaiting))
    console.info(`Not ready yet: ${title}. ${reason}`);
  if (!isPublishing) return;
  if (problems.length > 0) throw new Error("not published, because something is not ready");
  saved(await $publish({ data: { version } }), "publishing");
  console.info("Published. The game gets it when it is opened the next time.");
};

export const addAlbum = async (
  album: Album,
  { repository, folder, isPublishing, isReplacingSongs }: Options,
) => {
  if ((await $fetchAdmin()) === null)
    throw new Error("the panel uses another database than this script. Check DATABASE_URL");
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
  await finish(album, isPublishing);
};
