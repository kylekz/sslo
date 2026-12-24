import type { AttendanceCalendar } from "@sslo/content/calendars";
import type { GameCatalog } from "@sslo/content/catalog";
import type { CollectingEvent } from "@sslo/content/events";
import { type MissionEvent, RegularMission } from "@sslo/content/missions";
import type { NewsBanner } from "@sslo/content/news";
import { DAYS_IN_WEEK, type StarPass } from "@sslo/content/passes";
import { asc, eq } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Database } from "./Database.ts";
import {
  artistPacks,
  artists,
  attendanceCalendars,
  bundles,
  calendarDays,
  cardDesigns,
  cardEdges,
  collectingEvents,
  eventMissions,
  groupMembers,
  groups,
  missionEvents,
  missionTabs,
  news,
  passLevels,
  passMissions,
  profilePictures,
  profileSets,
  regularMissions,
  songDetails,
  songs,
  starPasses,
  themeReleases,
  themes,
  wallpapers,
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
  "code" | "title" | "koreanTitle" | "text" | "koreanText" | "link"
>;

const missionFields = ({ code, title, koreanTitle, text, koreanText, link }: MissionRow) => ({
  code,
  title: { english: title, korean: koreanTitle },
  text: { english: text, korean: koreanText },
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
        reward: row.reward,
      })),
    })),
  }));
};

export type StarPassRows = {
  readonly passes: ReadonlyArray<typeof starPasses.$inferSelect>;
  readonly levels: ReadonlyArray<typeof passLevels.$inferSelect>;
  /** In the order of their places, like the levels. */
  readonly missions: ReadonlyArray<typeof passMissions.$inferSelect>;
};

/** Puts the rows of star passes together. */
export const starPassesOf = ({
  passes,
  levels,
  missions,
}: StarPassRows): ReadonlyArray<StarPass> => {
  const levelsByPass = Map.groupBy(levels, ({ passCode }) => passCode);
  const missionsByPass = Map.groupBy(missions, ({ passCode }) => passCode);
  return passes.map((pass) => {
    const own = missionsByPass.get(pass.code) ?? [];
    const missionsAt = (time: "weekday" | "week", number: number) =>
      own
        .filter((row) => row[time] === number)
        .map((row) => ({ ...missionFields(row), goal: row.goal, points: row.points }));
    const weeks = Math.max(0, ...own.map(({ week }) => week ?? 0));
    return {
      kind: "star_pass",
      code: pass.code,
      name: { english: pass.name, korean: pass.koreanName },
      help: { english: pass.help, korean: pass.koreanHelp },
      banner: pass.banner,
      preview: pass.preview,
      shopPicture: pass.shopPicture,
      levelPrice: pass.levelPrice,
      premiumPrice: pass.premiumPrice,
      levels: (levelsByPass.get(pass.code) ?? []).map(({ points, free, premium, preview }) => ({
        points,
        free,
        premium,
        preview,
      })),
      daily: Array.from({ length: DAYS_IN_WEEK }, (_, weekday) => missionsAt("weekday", weekday)),
      weekly: Array.from({ length: weeks }, (_, index) => missionsAt("week", index + 1)),
    };
  });
};

export type CalendarRows = {
  readonly calendars: ReadonlyArray<typeof attendanceCalendars.$inferSelect>;
  /** In their order. */
  readonly days: ReadonlyArray<typeof calendarDays.$inferSelect>;
};

/** Puts the rows of attendance calendars together. */
export const calendarsOf = ({
  calendars,
  days,
}: CalendarRows): ReadonlyArray<AttendanceCalendar> => {
  const daysByCalendar = Map.groupBy(days, ({ calendarCode }) => calendarCode);
  return calendars.map((calendar) => ({
    kind: "calendar",
    code: calendar.code,
    name: { english: calendar.name, korean: calendar.koreanName },
    description: { english: calendar.description, korean: calendar.koreanDescription },
    help: { english: calendar.help, korean: calendar.koreanHelp },
    days: (daysByCalendar.get(calendar.code) ?? []).map(({ gifts }) => gifts),
  }));
};

export const newsBannerOf = ({
  code,
  name,
  picture,
  eventPicture,
  language,
  link,
  startsAt,
  endsAt,
}: typeof news.$inferSelect): NewsBanner => ({
  code,
  name,
  picture,
  eventPicture,
  language,
  link,
  times:
    startsAt === null || endsAt === null ? { kind: "event" } : { kind: "dates", startsAt, endsAt },
});

/** Which goals a mission can have depends on its period, which the table does not know. */
export const readRegularMissions = (rows: ReadonlyArray<typeof regularMissions.$inferSelect>) =>
  Schema.decodeUnknownEffect(Schema.Array(RegularMission))(
    rows.flatMap((row) => {
      const { period, use, goal, reward } = row;
      return use === "never" ? [] : [{ ...missionFields(row), period, use, goal, reward }];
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
    starPasses: db.select().from(starPasses).orderBy(asc(starPasses.code)),
    passLevels: db.select().from(passLevels).orderBy(asc(passLevels.level)),
    passMissions: db.select().from(passMissions).orderBy(asc(passMissions.position)),
    calendars: db.select().from(attendanceCalendars).orderBy(asc(attendanceCalendars.code)),
    calendarDays: db.select().from(calendarDays).orderBy(asc(calendarDays.day)),
    missions: db
      .select()
      .from(regularMissions)
      .orderBy(asc(regularMissions.period), asc(regularMissions.position)),
    wallpapers: db.select().from(wallpapers).orderBy(asc(wallpapers.code)),
    profileSets: db.select().from(profileSets).orderBy(asc(profileSets.code)),
    profilePictures: db.select().from(profilePictures).orderBy(asc(profilePictures.code)),
    artistPacks: db.select().from(artistPacks).orderBy(asc(artistPacks.code)),
    bundles: db.select().from(bundles).orderBy(asc(bundles.code)),
    news: db.select().from(news).orderBy(asc(news.position), asc(news.code)),
  });
  const membersByGroup = Map.groupBy(rows.members, ({ groupCode }) => groupCode);
  const themesByRelease = Map.groupBy(rows.themes, ({ releaseId }) => releaseId);
  const cardsByTheme = Map.groupBy(rows.cards, ({ themeCode }) => themeCode);
  const picturesBySet = Map.groupBy(rows.profilePictures, ({ setCode }) => setCode);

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
      ...starPassesOf({
        passes: rows.starPasses,
        levels: rows.passLevels,
        missions: rows.passMissions,
      }),
      ...calendarsOf({ calendars: rows.calendars, days: rows.calendarDays }),
    ],
    missions: yield* readRegularMissions(rows.missions),
    wallpapers: rows.wallpapers.map(({ groupCode, smallPicture, largePicture, ...wallpaper }) => ({
      ...wallpaper,
      group: groupCode,
      small: smallPicture,
      large: largePicture,
    })),
    profileSets: rows.profileSets.map(({ groupCode, ...set }) => ({
      ...set,
      group: groupCode,
      pictures: (picturesBySet.get(set.code) ?? []).map(({ code, memberCode, picture }) => ({
        code,
        member: memberCode,
        picture,
      })),
    })),
    artistPacks: rows.artistPacks.map(({ artistCode, ...pack }) => ({
      ...pack,
      artist: artistCode,
    })),
    bundles: rows.bundles.map(({ name, koreanName, text, koreanText, ...bundle }) => ({
      ...bundle,
      name: { english: name, korean: koreanName },
      text: { english: text, korean: koreanText },
    })),
    news: rows.news.map(newsBannerOf),
  };
  return {
    catalog,
    /** The themes an admin has released, including the ones that are live already. */
    released: new Set(rows.releases.filter(({ isReleased }) => isReleased).map(({ id }) => id)),
  };
}, Effect.orDie);
