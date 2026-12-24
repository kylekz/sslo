import { FIRST_NEW_CODE } from "@sslo/content/catalog";
import { ORIGINAL_CONTENT } from "@sslo/content/GameContent";
import { readCatalog } from "@sslo/database/catalog";
import { Database } from "@sslo/database/Database";
import {
  artists,
  cardDesigns,
  cardEdges,
  contentRevisions,
  groupMembers,
  groups,
  songs,
  themeReleases,
  themes,
} from "@sslo/database/schema";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { Effect, FileSystem, Schema } from "effect";
import { join } from "node:path";
import { AppConfig } from "../AppConfig.ts";
import { ORIGINAL_RELEASES } from "./originalReleases.ts";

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
const pathOf = (url: string): string => decodeURI(new URL(url).pathname).replace(/^\/cdn/, "");

/** The fan build that added ARTMS mixed up the names of four members. */
const MIXED_UP_MEMBERS: ReadonlyArray<readonly [member: number, artist: string]> = [
  [24002, "HaSeul"],
  [24003, "Kim Lip"],
  [24004, "JinSoul"],
  [24005, "Choerry"],
];

/** The groups it added show names as on solo cards, such as "HeeJin Vocal". */
const GROUPS_WITH_SOLO_NAMES = [23001, 24001];

/** It gave Chuu the dates of HeeJin. */
const CHUU = { birthday: "1999-10-20", debutedOn: "2017-12-28", debutAlbum: "Chuu" };

/** It also put all of ARTMS into one group, while LOONA has one for each album. */
const ARTMS = 24001;
/** Blue Blood is from another album than Virtual Angel, which HaSeul was not part of. */
const HYPER_EGO = {
  name: "Hyper-Ego",
  theme: 24001,
  song: 24001,
  artists: ["HeeJin", "Kim Lip", "JinSoul", "Choerry"],
};
/** Groups are named after their album, which the fan build did not do for the unit yyxy. */
const YYXY = { code: 23001, album: "beauty&thebeat" };
/** The songs of ARTMS show the small pictures of the card book, although the fan build has the right ones as well. */
const ARTMS_BACKGROUNDS = {
  dall: "/resources/images/game_bg/game_bg_artms_va.png",
  hyperEgo: "/resources/images/game_bg/game_bg_artms.png",
};

/** The albums the original game left Chuu out of: [+ +], [x x], [#], [12:00], [&] and [Flip That]. */
const GROUPS_WITHOUT_CHUU = [1001, 2001, 3001, 4001, 5001, 6001];

/**
 * What the first draft changes about the original game. It corrects the mistakes above, gives ARTMS a group for each
 * album, and gives Chuu her place after Yves. Players see her in a group once she has a card there.
 */
const prepareDraft = Effect.gen(function* () {
  const { db } = yield* Database;
  const people = yield* db.select().from(artists);
  let nextMember = FIRST_NEW_CODE;

  for (const [member, name] of MIXED_UP_MEMBERS) {
    yield* db
      .update(groupMembers)
      .set({ artistCode: people.find((artist) => artist.name === name)?.code })
      .where(eq(groupMembers.code, member));
  }

  yield* db
    .update(groupMembers)
    .set({ lettering: artists.lettering })
    .from(artists)
    .where(
      and(
        eq(artists.code, groupMembers.artistCode),
        inArray(groupMembers.groupCode, GROUPS_WITH_SOLO_NAMES),
      ),
    );

  yield* db.update(groups).set({ name: YYXY.album }).where(eq(groups.code, YYXY.code));

  const [artms] = yield* db.select().from(groups).where(eq(groups.code, ARTMS));
  if (artms !== undefined) {
    const { name, theme, song, artists: names } = HYPER_EGO;
    yield* db
      .update(groups)
      .set({ name: "DALL", background: ARTMS_BACKGROUNDS.dall })
      .where(eq(groups.code, ARTMS));
    yield* db
      .insert(groups)
      .values({ ...artms, code: FIRST_NEW_CODE, name, background: ARTMS_BACKGROUNDS.hyperEgo });
    yield* db.update(themes).set({ groupCode: FIRST_NEW_CODE }).where(eq(themes.code, theme));
    yield* db.update(songs).set({ groupCode: FIRST_NEW_CODE }).where(eq(songs.code, song));
    const former = yield* db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.groupCode, ARTMS))
      .orderBy(asc(groupMembers.position));
    for (const member of former) {
      const isCard = and(eq(cardDesigns.themeCode, theme), eq(cardDesigns.memberCode, member.code));
      const position = names.findIndex(
        (artist) => people.find(({ code }) => code === member.artistCode)?.name === artist,
      );
      if (position === -1) {
        yield* db.delete(cardDesigns).where(isCard);
        continue;
      }
      const code = nextMember++;
      yield* db
        .insert(groupMembers)
        .values({ ...member, code, groupCode: FIRST_NEW_CODE, position });
      yield* db.update(cardDesigns).set({ memberCode: code }).where(isCard);
    }
  }

  const chuu = people.find(({ name }) => name === "Chuu");
  const yves = people.find(({ name }) => name === "Yves");
  if (chuu === undefined || yves === undefined) return;
  yield* db.update(artists).set(CHUU).where(eq(artists.code, chuu.code));
  for (const groupCode of GROUPS_WITHOUT_CHUU) {
    const inGroup = eq(groupMembers.groupCode, groupCode);
    const [before] = yield* db
      .select({ position: groupMembers.position })
      .from(groupMembers)
      .where(and(inGroup, eq(groupMembers.artistCode, yves.code)));
    const position = (before?.position ?? 0) + 1;
    yield* db
      .update(groupMembers)
      .set({ position: sql`${groupMembers.position} + 1` })
      .where(and(inGroup, gte(groupMembers.position, position)));
    yield* db.insert(groupMembers).values({
      code: nextMember++,
      groupCode,
      artistCode: chuu.code,
      position,
      lettering: chuu.lettering,
      portrait: chuu.portrait,
      smallPlaceholder: chuu.smallPlaceholder,
      largePlaceholder: chuu.largePlaceholder,
    });
  }
});

const readOriginals = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const { contentRoot } = yield* AppConfig;
  const read = <A, I>(name: string, row: Schema.Codec<A, I>) =>
    Effect.flatMap(
      files.readFileString(join(contentRoot, "work/catalog", `${name}.json`)),
      Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(row))),
    );
  const tables = yield* Effect.all({
    texts: read("lcd", TextRow),
    members: read("atd", ArtistRow),
    groups: read("grd", GroupRow),
    edges: read("ttd", EdgesRow),
    themes: read("tmd", ThemeRow),
    cards: read("cdd", CardRow),
    songs: read("msd", SongRow),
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

/**
 * Copies what players can collect from the game's files into the database, where the admin panel can change it and add
 * more. The first publication is the original game, so that there always is one. Only does something the first time.
 */
export const seedCatalog = Effect.gen(function* () {
  const { db, transaction } = yield* Database;
  if ((yield* db.$count(contentRevisions)) > 0) return;
  const originals = yield* readOriginals;

  yield* transaction(
    Effect.gen(function* () {
      const people = yield* db
        .insert(artists)
        .values(originals.artists)
        .returning({ code: artists.code, name: artists.name });
      const artistCodes = new Map(people.map(({ code, name }) => [name, code]));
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
      const { catalog } = yield* readCatalog();
      yield* db
        .insert(contentRevisions)
        .values({ content: ORIGINAL_CONTENT, catalog, publishedAt: new Date(0) });
      yield* prepareDraft;
    }),
  );
  yield* Effect.logInfo(`Copied ${originals.cards.length} cards from the game's files`);
}).pipe(Effect.withSpan("seedCatalog"));
