import type { GameCatalog } from "@sslo/content/catalog";
import type { CollectingEvent } from "@sslo/content/events";
import { type MissionEvent, RegularMission } from "@sslo/content/missions";
import { asc, eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Database } from "./Database.ts";
import {
  artists,
  cardDesigns,
  cardEdges,
  collectingEvents,
  eventMissions,
  groupMembers,
  groups,
  missionEvents,
  missionTabs,
  regularMissions,
  songDetails,
  songs,
  themeReleases,
  themes,
} from "./schema.ts";

const withoutCode = ({ songCode: _, ...details }: typeof songDetails.$inferSelect) => details;

/** Undefined if something is missing that the game cannot show the event without. */
export const collectingEventOf = (
  row: typeof collectingEvents.$inferSelect,
): CollectingEvent | undefined =>
  row.banner === null
    ? undefined
    : {
        kind: "collecting",
        code: row.code,
        name: { english: row.name, korean: row.koreanName },
        item: { english: row.item, korean: row.koreanItem },
        description: { english: row.description, korean: row.koreanDescription },
        help: { english: row.help, korean: row.koreanHelp },
        itemPicture: row.itemPicture,
        background: row.background,
        banner: row.banner,
        normalBox: { price: row.normalPrice, contents: row.normalContents },
        premiumBox: {
          price: row.premiumPrice,
          diamonds: row.premiumDiamonds,
          hours: row.premiumHours,
          perDay: row.premiumPerDay,
          contents: row.premiumContents,
        },
      };

type MissionRow = Pick<
  typeof eventMissions.$inferSelect,
  "code" | "title" | "koreanTitle" | "text" | "koreanText" | "reward" | "link"
>;

const missionFields = ({
  code,
  title,
  koreanTitle,
  text,
  koreanText,
  reward,
  link,
}: MissionRow) => ({
  code,
  title: { english: title, korean: koreanTitle },
  text: { english: text, korean: koreanText },
  reward,
  link,
});

export type MissionEventRows = {
  readonly events: ReadonlyArray<typeof missionEvents.$inferSelect>;
  /** In the order of their places, like the missions. */
  readonly tabs: ReadonlyArray<typeof missionTabs.$inferSelect>;
  readonly missions: ReadonlyArray<typeof eventMissions.$inferSelect>;
};

/** Puts the rows of events together. */
export const missionEventsOf = ({
  events,
  tabs,
  missions,
}: MissionEventRows): ReadonlyArray<MissionEvent> => {
  const tabsByEvent = Map.groupBy(tabs, ({ eventCode }) => eventCode);
  const missionsByTab = Map.groupBy(missions, ({ eventCode, tab }) => `${eventCode}:${tab}`);
  return events.map((event) => ({
    kind: "missions",
    code: event.code,
    name: { english: event.name, korean: event.koreanName },
    help: { english: event.help, korean: event.koreanHelp },
    banner: event.banner,
    footer: event.footer,
    backdrop: event.backdrop,
    footerTitle: { english: event.footerTitle, korean: event.koreanFooterTitle },
    tabs: (tabsByEvent.get(event.code) ?? []).map((tab) => ({
      title: { english: tab.title, korean: tab.koreanTitle },
      description: { english: tab.description, korean: tab.koreanDescription },
      background: tab.background,
      missions: (missionsByTab.get(`${event.code}:${tab.position}`) ?? []).map((row) => ({
        ...missionFields(row),
        goal: row.goal,
      })),
    })),
  }));
};

/** Which goals a mission can have depends on its period, which the table does not know. */
export const readRegularMissions = (rows: ReadonlyArray<typeof regularMissions.$inferSelect>) =>
  Schema.decodeUnknownEffect(Schema.Array(RegularMission))(
    rows.flatMap((row) => {
      const { period, use, goal } = row;
      return use === "never" ? [] : [{ ...missionFields(row), period, use, goal }];
    }),
  );

/** Reads what players can collect as the admin panel has it now, published or not. */
export const readCatalog = Effect.fn("readCatalog")(function* () {
  const { db } = yield* Database;
  const rows = yield* Effect.all({
    artists: db.select().from(artists).orderBy(asc(artists.code)),
    groups: db.select().from(groups).orderBy(asc(groups.code)),
    members: db.select().from(groupMembers).orderBy(asc(groupMembers.position)),
    edges: db.select().from(cardEdges).orderBy(asc(cardEdges.code)),
    releases: db.select().from(themeReleases).orderBy(asc(themeReleases.id)),
    themes: db.select().from(themes).orderBy(asc(themes.code)),
    cards: db.select().from(cardDesigns).orderBy(asc(cardDesigns.code)),
    songs: db
      .select()
      .from(songs)
      .leftJoin(songDetails, eq(songDetails.songCode, songs.code))
      .orderBy(asc(songs.code)),
    collecting: db.select().from(collectingEvents).orderBy(asc(collectingEvents.code)),
    missionEvents: db.select().from(missionEvents).orderBy(asc(missionEvents.code)),
    missionTabs: db.select().from(missionTabs).orderBy(asc(missionTabs.position)),
    eventMissions: db.select().from(eventMissions).orderBy(asc(eventMissions.position)),
    missions: db
      .select()
      .from(regularMissions)
      .orderBy(asc(regularMissions.period), asc(regularMissions.position)),
  });
  const membersByGroup = Map.groupBy(rows.members, ({ groupCode }) => groupCode);
  const themesByRelease = Map.groupBy(rows.themes, ({ releaseId }) => releaseId);
  const cardsByTheme = Map.groupBy(rows.cards, ({ themeCode }) => themeCode);

  const catalog: GameCatalog = {
    artists: rows.artists.map(({ code, name, birthday, debutedOn, debutAlbum }) => ({
      code,
      name,
      birthday,
      debutedOn,
      debutAlbum,
    })),
    groups: rows.groups.map(({ albumPicture, albumColour, albumTextColour, ...group }) => ({
      ...group,
      album:
        albumPicture === null || albumColour === null || albumTextColour === null
          ? null
          : { picture: albumPicture, colour: albumColour, textColour: albumTextColour },
      members: (membersByGroup.get(group.code) ?? []).map(
        ({ code, artistCode, lettering, portrait, smallPlaceholder, largePlaceholder }) => ({
          code,
          artist: artistCode,
          lettering,
          portrait,
          smallPlaceholder,
          largePlaceholder,
        }),
      ),
    })),
    edges: rows.edges.map(({ code, name, gradeC, gradeB, gradeA, gradeS, gradeR }) => ({
      code,
      name,
      pictures: { C: gradeC, B: gradeB, A: gradeA, S: gradeS, R: gradeR },
    })),
    releases: rows.releases.map((release) => ({
      id: release.id,
      isLimited: release.isLimited,
      tenOffer: release.tenOffer,
      oneOffer: release.oneOffer,
      tenPicture: release.tenPicture,
      onePicture: release.onePicture,
      backdrop: release.backdrop,
      releasedAt: release.releasedAt?.getTime() ?? null,
      themes: (themesByRelease.get(release.id) ?? []).map((theme) => ({
        code: theme.code,
        name: theme.name,
        group: theme.groupCode,
        edges: theme.edgesCode,
        smallName: theme.smallName,
        largeName: theme.largeName,
        cards: (cardsByTheme.get(theme.code) ?? []).map((card) => ({
          code: card.code,
          member: card.memberCode,
          isPrism: card.isPrism,
          small: card.smallPicture,
          large: card.largePicture,
        })),
      })),
    })),
    songs: rows.songs.map(({ songs: { groupCode, ...song }, song_details: details }) => ({
      ...song,
      group: groupCode,
      details: details && withoutCode(details),
    })),
    events: [
      ...rows.collecting.flatMap((row) => collectingEventOf(row) ?? []),
      ...missionEventsOf({
        events: rows.missionEvents,
        tabs: rows.missionTabs,
        missions: rows.eventMissions,
      }),
    ],
    missions: yield* readRegularMissions(rows.missions),
  };
  return {
    catalog,
    /** The themes an admin has released, including the ones that are live already. */
    released: new Set(rows.releases.filter(({ isReleased }) => isReleased).map(({ id }) => id)),
  };
}, Effect.orDie);
