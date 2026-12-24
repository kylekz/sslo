import type { Admin } from "@sslo/auth/AdminSessions";
import type { AdminAction } from "@sslo/content/adminActions";
import {
  FIRST_NEW_CODE,
  type GameCatalog,
  type Group,
  GROUP_SIZE,
  memberNames,
  SOLO_POSITIONS,
  themesIn,
} from "@sslo/content/catalog";
import { Database } from "@sslo/database/Database";
import { artists, groupMembers, groups, songs, themes } from "@sslo/database/schema";
import { asc, eq, inArray, max } from "drizzle-orm";
import { Context, Effect, Layer } from "effect";
import { ActivityLog } from "./activityLog.server";
import { Draft } from "./draft.server";
import { addressOf, Pictures } from "./pictures.server";
import { Refused } from "./refused.server";

export type ArtistProfile = {
  readonly name: string;
  readonly birthday: string | null;
  readonly debutedOn: string | null;
  readonly debutAlbum: string | null;
  /** The name as a picture, which the browser draws. */
  readonly lettering: Uint8Array;
};

/** An artist's face as the game shows it. The browser makes all of them from photos. */
export type ArtistPictures = {
  readonly portrait: Uint8Array | undefined;
  /** The grey card that stands for one the player does not have. */
  readonly placeholder: { readonly small: Uint8Array; readonly large: Uint8Array } | undefined;
};

export type GroupLook = {
  readonly name: string;
  readonly emblem: Uint8Array | undefined;
  readonly cover: Uint8Array | undefined;
  readonly background: Uint8Array | undefined;
};

type CatalogChange = Extract<AdminAction, { kind: "catalog_changed" }>;

type ArtistRow = typeof artists.$inferSelect;

const make = Effect.gen(function* () {
  const { db } = yield* Database;
  const draft = yield* Draft;
  const pictures = yield* Pictures;
  const log = yield* ActivityLog;

  const record = (
    admin: Admin,
    subject: CatalogChange["subject"],
    change: CatalogChange["change"],
    name: string,
  ) => log.record(admin, { kind: "catalog_changed", subject, change, name });

  const namesIn = (catalog: GameCatalog, group: Group) =>
    memberNames(group, new Map(catalog.artists.map((artist) => [artist.code, artist])));

  const list = Effect.fn("GroupLibrary.list")(function* () {
    const { live, draft: catalog } = yield* draft.catalogs;
    const liveMembers = new Map(live.groups.map(({ code, members }) => [code, members.length]));
    const themesByGroup = Map.groupBy(themesIn(catalog), ({ group }) => group);
    const songsByGroup = Map.groupBy(catalog.songs, ({ group }) => group);
    return catalog.groups.map((group) => ({
      code: group.code,
      name: group.name,
      emblem: addressOf(group.emblem),
      members: Array.from(namesIn(catalog, group).values()),
      themes: themesByGroup.get(group.code)?.length ?? 0,
      songs: songsByGroup.get(group.code)?.length ?? 0,
      isLive: liveMembers.has(group.code),
      /** Members who are not in players' decks yet. */
      newMembers: group.members.length - (liveMembers.get(group.code) ?? 0),
    }));
  });

  const find = Effect.fn("GroupLibrary.find")(function* (code: number) {
    const { live, draft: catalog } = yield* draft.catalogs;
    const group = catalog.groups.find((candidate) => candidate.code === code);
    if (group === undefined) return undefined;
    const names = namesIn(catalog, group);
    const liveGroup = live.groups.find((candidate) => candidate.code === code);
    const liveMembers = new Set(liveGroup?.members.map((member) => member.code));
    const releases = catalog.releases.filter(({ themes: all }) =>
      all.some((theme) => theme.group === code),
    );
    return {
      code,
      name: group.name,
      emblem: addressOf(group.emblem),
      cover: addressOf(group.cover),
      background: addressOf(group.background),
      isLive: liveGroup !== undefined,
      songs: catalog.songs
        .filter((song) => song.group === code)
        .map((song) => ({ code: song.code, name: song.name })),
      members: group.members.map((member) => ({
        code: member.code,
        artist: member.artist,
        name: names.get(member.code) ?? "Unknown",
        portrait: addressOf(member.portrait),
        placeholder: addressOf(member.largePlaceholder),
        isLive: liveMembers.has(member.code),
      })),
      themes: releases.flatMap(({ isLimited, themes: all }) =>
        all.map((theme) => {
          const withCard = new Set(theme.cards.map(({ member }) => member));
          return {
            code: theme.code,
            name: theme.name,
            isLimited,
            cards: withCard.size,
            membersWithoutCard: group.members
              .filter((member) => !withCard.has(member.code))
              .map((member) => names.get(member.code) ?? "Unknown"),
          };
        }),
      ),
    };
  });

  const listArtists = Effect.fn("GroupLibrary.listArtists")(function* () {
    const rows = yield* db.select().from(artists).orderBy(asc(artists.code));
    const { draft: catalog } = yield* draft.catalogs;
    return rows.map(({ code, name, birthday, debutedOn, debutAlbum, portrait }) => ({
      code,
      name,
      birthday,
      debutedOn,
      debutAlbum,
      portrait: addressOf(portrait),
      groups: catalog.groups
        .filter(({ members }) => members.some(({ artist }) => artist === code))
        .map((group) => group.name),
    }));
  }, Effect.orDie);

  const savePictures = Effect.fnUntraced(function* ({ portrait, placeholder }: ArtistPictures) {
    return {
      ...(portrait && { portrait: yield* pictures.save("portrait", portrait) }),
      ...(placeholder && {
        smallPlaceholder: yield* pictures.save("smallCard", placeholder.small),
        largePlaceholder: yield* pictures.save("largeCard", placeholder.large),
      }),
    };
  });

  const createArtist = Effect.fn("GroupLibrary.createArtist")(
    (
      admin: Admin,
      { lettering, ...profile }: ArtistProfile,
      {
        portrait,
        placeholder,
      }: Required<{ [K in keyof ArtistPictures]: NonNullable<ArtistPictures[K]> }>,
    ) =>
      draft.change(
        Effect.gen(function* () {
          yield* db
            .insert(artists)
            .values({
              ...profile,
              lettering: yield* pictures.save("lettering", lettering),
              portrait: yield* pictures.save("portrait", portrait),
              smallPlaceholder: yield* pictures.save("smallCard", placeholder.small),
              largePlaceholder: yield* pictures.save("largeCard", placeholder.large),
            })
            .pipe(Effect.orDie);
          yield* record(admin, "artist", "created", profile.name);
        }),
      ),
  );

  /** A new name shows up in every group. The pictures only count for groups the artist joins later. */
  const changeArtist = Effect.fn("GroupLibrary.changeArtist")(
    (
      admin: Admin,
      code: number,
      { lettering, ...profile }: ArtistProfile,
      uploads: ArtistPictures,
    ) =>
      draft.change(
        Effect.gen(function* () {
          const [before] = yield* db
            .select({ name: artists.name })
            .from(artists)
            .where(eq(artists.code, code))
            .pipe(Effect.orDie);
          const name =
            before?.name === profile.name
              ? {}
              : { lettering: yield* pictures.save("lettering", lettering) };
          yield* db
            .update(artists)
            .set({ ...profile, ...name, ...(yield* savePictures(uploads)) })
            .where(eq(artists.code, code))
            .pipe(Effect.orDie);
          if (name.lettering !== undefined) {
            yield* db
              .update(groupMembers)
              .set({ lettering: name.lettering })
              .where(eq(groupMembers.artistCode, code))
              .pipe(Effect.orDie);
          }
          yield* record(admin, "artist", "changed", profile.name);
        }),
      ),
  );

  const removeArtist = Effect.fn("GroupLibrary.removeArtist")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const places = db.$count(groupMembers, eq(groupMembers.artistCode, code));
        if ((yield* Effect.orDie(places)) > 0)
          return yield* new Refused({ reason: "artist_is_used" });
        const [removed] = yield* db
          .delete(artists)
          .where(eq(artists.code, code))
          .returning({ name: artists.name })
          .pipe(Effect.orDie);
        if (removed !== undefined) yield* record(admin, "artist", "deleted", removed.name);
      }),
    ),
  );

  const nextMemberCode = Effect.gen(function* () {
    const [last] = yield* db
      .select({ code: max(groupMembers.code) })
      .from(groupMembers)
      .pipe(Effect.orDie);
    return Math.max((last?.code ?? 0) + 1, FIRST_NEW_CODE);
  });

  /** A place in a group, which starts with the artist's own pictures. */
  const placeOf = (artist: ArtistRow) => ({
    artistCode: artist.code,
    lettering: artist.lettering,
    portrait: artist.portrait,
    smallPlaceholder: artist.smallPlaceholder,
    largePlaceholder: artist.largePlaceholder,
  });

  /** One artist alone makes a solo group, which has the same artist once for each position. */
  const create = Effect.fn("GroupLibrary.create")(
    (
      admin: Admin,
      look: { [K in keyof GroupLook]: NonNullable<GroupLook[K]> },
      artistCodes: ReadonlyArray<number>,
    ) =>
      draft.change(
        Effect.gen(function* () {
          const found = yield* db
            .select()
            .from(artists)
            .where(inArray(artists.code, [...artistCodes]))
            .pipe(Effect.orDie);
          const byCode = new Map(found.map((artist) => [artist.code, artist]));
          const chosen = artistCodes.flatMap((code) => byCode.get(code) ?? []);
          const [first] = chosen;
          const members =
            chosen.length === 1 && first !== undefined ? SOLO_POSITIONS.map(() => first) : chosen;
          if (members.length < GROUP_SIZE.smallest || members.length > GROUP_SIZE.largest)
            return yield* new Refused({ reason: "group_size" });
          const [last] = yield* db
            .select({ code: max(groups.code) })
            .from(groups)
            .pipe(Effect.orDie);
          const code = Math.max((last?.code ?? 0) + 1, FIRST_NEW_CODE);
          yield* db
            .insert(groups)
            .values({
              code,
              name: look.name,
              emblem: yield* pictures.save("emblem", look.emblem),
              cover: yield* pictures.save("cover", look.cover),
              background: yield* pictures.save("background", look.background),
            })
            .pipe(Effect.orDie);
          const firstMember = yield* nextMemberCode;
          yield* db
            .insert(groupMembers)
            .values(
              members.map((artist, position) => ({
                code: firstMember + position,
                groupCode: code,
                position,
                ...placeOf(artist),
              })),
            )
            .pipe(Effect.orDie);
          yield* record(admin, "group", "created", look.name);
          return code;
        }),
      ),
  );

  const changeLook = Effect.fn("GroupLibrary.changeLook")(
    (admin: Admin, code: number, { name, emblem, cover, background }: GroupLook) =>
      draft.change(
        Effect.gen(function* () {
          yield* db
            .update(groups)
            .set({
              name,
              ...(emblem && { emblem: yield* pictures.save("emblem", emblem) }),
              ...(cover && { cover: yield* pictures.save("cover", cover) }),
              ...(background && { background: yield* pictures.save("background", background) }),
            })
            .where(eq(groups.code, code))
            .pipe(Effect.orDie);
          yield* record(admin, "group", "changed", name);
        }),
      ),
  );

  const nameOf = Effect.fnUntraced(function* (code: number) {
    const [group] = yield* db
      .select({ name: groups.name })
      .from(groups)
      .where(eq(groups.code, code))
      .pipe(Effect.orDie);
    return group?.name ?? (yield* Effect.die("there is no such group"));
  });

  const remove = Effect.fn("GroupLibrary.remove")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { catalog } = yield* draft.live;
        if (catalog.groups.some((group) => group.code === code))
          return yield* new Refused({ reason: "is_live" });
        const uses = yield* Effect.all([
          db.$count(themes, eq(themes.groupCode, code)),
          db.$count(songs, eq(songs.groupCode, code)),
        ]).pipe(Effect.orDie);
        if (uses.some((count) => count > 0)) return yield* new Refused({ reason: "group_is_used" });
        const name = yield* nameOf(code);
        yield* db.delete(groups).where(eq(groups.code, code)).pipe(Effect.orDie);
        yield* record(admin, "group", "deleted", name);
      }),
    ),
  );

  /** From the next publication on, the cards of another group play the song. */
  const moveSong = Effect.fn("GroupLibrary.moveSong")((admin: Admin, song: number, group: number) =>
    draft.change(
      Effect.gen(function* () {
        yield* db
          .update(songs)
          .set({ groupCode: group })
          .where(eq(songs.code, song))
          .pipe(Effect.orDie);
        yield* record(admin, "group", "changed", yield* nameOf(group));
      }),
    ),
  );

  const membersOf = (group: number) =>
    db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.groupCode, group))
      .orderBy(asc(groupMembers.position))
      .pipe(Effect.orDie);

  /** Writes the places of all members, so that they always count from 0. */
  const reorder = (members: ReadonlyArray<{ readonly code: number }>) =>
    Effect.forEach(members, ({ code }, position) =>
      db.update(groupMembers).set({ position }).where(eq(groupMembers.code, code)),
    ).pipe(Effect.orDie);

  /** `position` is the place the artist gets, counted from 0. The members from there on move back. */
  const addMember = Effect.fn("GroupLibrary.addMember")(
    (admin: Admin, group: number, artistCode: number, position: number) =>
      draft.change(
        Effect.gen(function* () {
          const members = yield* membersOf(group);
          if (members.length >= GROUP_SIZE.largest)
            return yield* new Refused({ reason: "group_size" });
          const [artist] = yield* db
            .select()
            .from(artists)
            .where(eq(artists.code, artistCode))
            .pipe(Effect.orDie);
          if (artist === undefined) return yield* Effect.die("there is no such artist");
          const code = yield* nextMemberCode;
          yield* db
            .insert(groupMembers)
            .values({ code, groupCode: group, position, ...placeOf(artist) })
            .pipe(Effect.orDie);
          yield* reorder([...members.slice(0, position), { code }, ...members.slice(position)]);
          yield* record(admin, "group", "changed", yield* nameOf(group));
        }),
      ),
  );

  const locateMember = Effect.fnUntraced(function* (code: number) {
    const [member] = yield* db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.code, code))
      .pipe(Effect.orDie);
    return member ?? (yield* Effect.die("there is no such member"));
  });

  const moveMember = Effect.fn("GroupLibrary.moveMember")(
    (admin: Admin, code: number, position: number) =>
      draft.change(
        Effect.gen(function* () {
          const member = yield* locateMember(code);
          const others = (yield* membersOf(member.groupCode)).filter((row) => row.code !== code);
          yield* reorder([...others.slice(0, position), member, ...others.slice(position)]);
          yield* record(admin, "group", "changed", yield* nameOf(member.groupCode));
        }),
      ),
  );

  /** Pictures for this group only, such as the ones of a new album. */
  const putMemberPictures = Effect.fn("GroupLibrary.putMemberPictures")(
    (admin: Admin, code: number, uploads: ArtistPictures) =>
      draft.change(
        Effect.gen(function* () {
          const member = yield* locateMember(code);
          yield* db
            .update(groupMembers)
            .set(yield* savePictures(uploads))
            .where(eq(groupMembers.code, code))
            .pipe(Effect.orDie);
          yield* record(admin, "group", "changed", yield* nameOf(member.groupCode));
        }),
      ),
  );

  /** Also removes the cards this member has in the group's themes. */
  const removeMember = Effect.fn("GroupLibrary.removeMember")((admin: Admin, code: number) =>
    draft.change(
      Effect.gen(function* () {
        const { catalog } = yield* draft.live;
        const member = yield* locateMember(code);
        if (catalog.groups.some((group) => group.members.some((row) => row.code === code)))
          return yield* new Refused({ reason: "is_live" });
        const others = (yield* membersOf(member.groupCode)).filter((row) => row.code !== code);
        if (others.length < GROUP_SIZE.smallest)
          return yield* new Refused({ reason: "group_size" });
        yield* db.delete(groupMembers).where(eq(groupMembers.code, code)).pipe(Effect.orDie);
        yield* reorder(others);
        yield* record(admin, "group", "changed", yield* nameOf(member.groupCode));
      }),
    ),
  );

  return {
    list,
    find,
    create,
    changeLook,
    remove,
    moveSong,
    addMember,
    moveMember,
    putMemberPictures,
    removeMember,
    listArtists,
    createArtist,
    changeArtist,
    removeArtist,
  };
});

export type GroupDetails = NonNullable<
  Effect.Success<ReturnType<Effect.Success<typeof make>["find"]>>
>;
export type ArtistDetails = Effect.Success<
  ReturnType<Effect.Success<typeof make>["listArtists"]>
>[number];

/** Artists, and the groups their cards are played in. */
export class GroupLibrary extends Context.Service<GroupLibrary, Effect.Success<typeof make>>()(
  "@sslo/admin/GroupLibrary",
) {
  static readonly layer = Layer.effect(GroupLibrary, make);
}
