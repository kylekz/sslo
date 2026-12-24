import { Database } from "@sslo/database/Database";
import {
  artists,
  cardDesigns,
  cardEdges,
  groupMembers,
  groups,
  songDetails,
  songs,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import { Effect, Schema } from "effect";
import { readTable } from "../catalog/Catalog.ts";
import { ORIGINAL_RELEASES } from "../catalog/originalReleases.ts";
import type { ContentKind } from "./kinds.ts";

const TextRow = Schema.Struct({ code: Schema.Int, enUS: Schema.NullOr(Schema.String) });

const ArtistRow = Schema.Struct({
  code: Schema.Int,
  group: Schema.Int,
  orderIndex: Schema.Int,
  localeName: Schema.Int,
  birthday: Schema.Int,
  debut: Schema.Int,
  debutAlbum: Schema.Int,
  nameImage: Schema.String,
  profileImage: Schema.String,
  emptyImageSmall: Schema.String,
  emptyImageLarge: Schema.String,
});

const GroupRow = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  emblemImage: Schema.String,
  bestCardbookImage: Schema.String,
});

const EdgesRow = Schema.Struct({
  code: Schema.Int,
  gradeC: Schema.String,
  gradeB: Schema.String,
  gradeA: Schema.String,
  gradeS: Schema.String,
  gradeR: Schema.String,
});

const SongRow = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  groupData: Schema.Int,
  /** The picture behind the notes. All songs of an album have the same one. */
  image: Schema.String,
});

const ThemeRow = Schema.Struct({
  code: Schema.Int,
  localeName: Schema.Int,
  themeTypeCode: Schema.Int,
  nameImageSmall: Schema.String,
  nameImageLarge: Schema.String,
});

const CardRow = Schema.Struct({
  code: Schema.Int,
  theme: Schema.Int,
  groupID: Schema.Int,
  artistID: Schema.Int,
  /** 1 for prism cards. */
  type: Schema.Int,
  cardImageSmall: Schema.String,
  cardImageLarge: Schema.String,
  /** Null for cards that were never limited. */
  sellStartAt: Schema.NullOr(Schema.Finite),
});

/** Tables name files by their address on one of the original CDNs. */
export const pathOf = (url: string): string =>
  decodeURI(new URL(url).pathname).replace(/^\/cdn/, "");

const readOriginals = Effect.gen(function* () {
  const tables = yield* Effect.all({
    texts: readTable("lcd", TextRow),
    members: readTable("atd", ArtistRow),
    groups: readTable("grd", GroupRow),
    edges: readTable("ttd", EdgesRow),
    themes: readTable("tmd", ThemeRow),
    cards: readTable("cdd", CardRow),
    songs: readTable("msd", SongRow),
  });

  const texts = new Map(tables.texts.map(({ code, enUS }) => [code, enUS?.trim()]));
  const textOf = (code: number) => texts.get(code) ?? "Unknown";

  // Some groups were only for events that have ended, and power-up cards belong to none
  const groupsWithCards = new Set(tables.cards.map(({ groupID }) => groupID));
  const groupRows = tables.groups.filter(({ code }) => groupsWithCards.has(code));
  const groupCodes = new Set(groupRows.map(({ code }) => code));
  const memberRows = tables.members.filter(({ group }) => groupCodes.has(group));
  const cardRows = tables.cards.filter(({ groupID }) => groupCodes.has(groupID));
  const cardsByTheme = Map.groupBy(cardRows, ({ theme }) => theme);
  const themeRows = tables.themes.filter(({ code }) => cardsByTheme.has(code));

  const limited = new Set(ORIGINAL_RELEASES.flatMap(({ themes: codes }) => codes));
  const releases = [
    ...themeRows
      .filter(({ code }) => !limited.has(code))
      .map(({ code }) => ({ codes: [code], offers: null, isLimited: false, releasedAt: null })),
    ...ORIGINAL_RELEASES.map(({ themes: codes, offers }) => ({
      codes,
      offers,
      isLimited: true,
      releasedAt: new Date(cardsByTheme.get(codes[0])?.[0]?.sellStartAt ?? 0),
    })),
  ];
  const releaseOf = new Map(releases.flatMap(({ codes }) => codes.map((code) => [code, codes[0]])));
  const picturesOf = (member: typeof ArtistRow.Type) => ({
    lettering: pathOf(member.nameImage),
    portrait: pathOf(member.profileImage),
    smallPlaceholder: pathOf(member.emptyImageSmall),
    largePlaceholder: pathOf(member.emptyImageLarge),
  });
  const membersByName = Map.groupBy(memberRows, ({ localeName }) => textOf(localeName));

  return {
    // The first row of an artist wins, which is the one in [+ +] for all but Chuu
    artists: Array.from(membersByName).flatMap(([name, [member]]) =>
      member === undefined
        ? []
        : [
            {
              name,
              birthday: textOf(member.birthday),
              debutedOn: textOf(member.debut),
              debutAlbum: textOf(member.debutAlbum),
              ...picturesOf(member),
            },
          ],
    ),
    groups: groupRows.map((group) => ({
      code: group.code,
      name: textOf(group.localeName),
      emblem: pathOf(group.emblemImage),
      cover: pathOf(group.bestCardbookImage),
      background: pathOf(
        tables.songs.find(({ groupData }) => groupData === group.code)?.image ??
          group.bestCardbookImage,
      ),
    })),
    members: memberRows.map((member) => ({
      code: member.code,
      groupCode: member.group,
      artist: textOf(member.localeName),
      position: member.orderIndex,
      ...picturesOf(member),
    })),
    songs: tables.songs.map(({ code, localeName, groupData }) => ({
      code,
      name: textOf(localeName),
      groupCode: groupData,
    })),
    edges: tables.edges.map((edges) => {
      const theme = themeRows.find(({ themeTypeCode }) => themeTypeCode === edges.code);
      return {
        code: edges.code,
        // The regular themes all share the first ones
        name: edges.code === 0 || theme === undefined ? "Basic" : textOf(theme.localeName),
        gradeC: pathOf(edges.gradeC),
        gradeB: pathOf(edges.gradeB),
        gradeA: pathOf(edges.gradeA),
        gradeS: pathOf(edges.gradeS),
        gradeR: pathOf(edges.gradeR),
      };
    }),
    releases: releases.map(({ codes: [id = 0], offers, isLimited, releasedAt }) => ({
      id,
      isLimited,
      tenOffer: offers?.ten,
      oneOffer: offers?.one,
      isReleased: true,
      releasedAt,
      createdAt: releasedAt ?? new Date(0),
    })),
    themes: themeRows.map((theme) => ({
      code: theme.code,
      releaseId: releaseOf.get(theme.code) ?? theme.code,
      name: textOf(theme.localeName),
      groupCode: cardsByTheme.get(theme.code)?.[0]?.groupID ?? 0,
      edgesCode: theme.themeTypeCode,
      smallName: pathOf(theme.nameImageSmall),
      largeName: pathOf(theme.nameImageLarge),
    })),
    cards: cardRows.map((card) => ({
      code: card.code,
      themeCode: card.theme,
      memberCode: card.artistID,
      isPrism: card.type === 1,
      smallPicture: pathOf(card.cardImageSmall),
      largePicture: pathOf(card.cardImageLarge),
    })),
  };
});

/** The original artists, groups, themes, cards, edges and songs, from the game's files. */
const addOriginals = Effect.gen(function* () {
  const { db } = yield* Database;
  const originals = yield* readOriginals;
  // Their numbers are ours, because the game has none. The custom seed relies on them
  const people = originals.artists.map((artist, index) => ({ ...artist, code: index + 1 }));
  const artistCodes = new Map(people.map(({ code, name }) => [name, code]));
  yield* db.insert(artists).values(people);
  yield* db.insert(groups).values(originals.groups);
  yield* db.insert(groupMembers).values(
    originals.members.map(({ artist, ...member }) => ({
      ...member,
      artistCode: artistCodes.get(artist) ?? 0,
    })),
  );
  yield* db.insert(songs).values(originals.songs);
  yield* db.insert(cardEdges).values(originals.edges);
  yield* db.insert(themeReleases).values(originals.releases);
  yield* db.insert(themes).values(originals.themes);
  yield* db.insert(cardDesigns).values(originals.cards);
});

/** What players can collect, and the songs they play it in. */
export const collectibles = {
  name: "collectibles",
  tables: [
    artists,
    groups,
    groupMembers,
    songs,
    songDetails,
    cardEdges,
    themeReleases,
    themes,
    cardDesigns,
  ],
  addOriginals,
} satisfies ContentKind;
