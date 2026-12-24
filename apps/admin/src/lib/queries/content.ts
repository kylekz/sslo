import { type EdgeSource, loadLetters, samplesOf } from "@/lib/edges";
import { $fetchCalendar } from "@/lib/functions/calendars";
import {
  $fetchContent,
  $fetchGame,
  $fetchPrizeOptions,
  $fetchPublications,
} from "@/lib/functions/content";
import { $fetchEdges } from "@/lib/functions/edges";
import { $fetchEvent, $fetchEvents } from "@/lib/functions/events";
import { $fetchArtists, $fetchGroup, $fetchGroups } from "@/lib/functions/groups";
import { $fetchMissionEvent, $fetchMissionOptions, $fetchMissions } from "@/lib/functions/missions";
import { $fetchNews } from "@/lib/functions/news";
import { $fetchStarPass } from "@/lib/functions/passes";
import { $fetchSong, $fetchSongs } from "@/lib/functions/songs";
import { $fetchStoreItems } from "@/lib/functions/store";
import { $fetchTheme, $fetchThemes } from "@/lib/functions/themes";
import { loadRecording } from "@/lib/song-files";
import type { SongDetails } from "@sslo/content/catalog";
import { queryOptions } from "@tanstack/react-query";

export const gameQuery = queryOptions({
  queryKey: ["game"],
  queryFn: ({ signal }) => $fetchGame({ signal }),
  staleTime: Number.POSITIVE_INFINITY,
});

/** Themes, albums, artists and pictures that a gift can hold, with their names. */
export const prizeOptionsQuery = queryOptions({
  queryKey: ["content", "prize-options"],
  queryFn: ({ signal }) => $fetchPrizeOptions({ signal }),
});

/** What is live, the draft, and how they differ. */
export const contentQuery = queryOptions({
  queryKey: ["content"],
  queryFn: ({ signal }) => $fetchContent({ signal }),
});

export const publicationsQuery = queryOptions({
  queryKey: ["content", "publications"],
  queryFn: ({ signal }) => $fetchPublications({ signal }),
});

/** Themes, groups, artists and card edges refer to each other, so a change to one loads all of them again. */
export const themesQuery = queryOptions({
  queryKey: ["catalog", "themes"],
  queryFn: ({ signal }) => $fetchThemes({ signal }),
});

// Something that was just deleted does not come back by asking again
export const themeQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "themes", code],
    queryFn: ({ signal }) => $fetchTheme({ data: { code }, signal }),
    retry: false,
  });

export const groupsQuery = queryOptions({
  queryKey: ["catalog", "groups"],
  queryFn: ({ signal }) => $fetchGroups({ signal }),
});

export const groupQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "groups", code],
    queryFn: ({ signal }) => $fetchGroup({ data: { code }, signal }),
    retry: false,
  });

export const artistsQuery = queryOptions({
  queryKey: ["catalog", "artists"],
  queryFn: ({ signal }) => $fetchArtists({ signal }),
});

export const edgesQuery = queryOptions({
  queryKey: ["catalog", "edges"],
  queryFn: ({ signal }) => $fetchEdges({ signal }),
});

export const eventsQuery = queryOptions({
  queryKey: ["catalog", "events"],
  queryFn: ({ signal }) => $fetchEvents({ signal }),
});

/** An event with missions. */
export const missionEventQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "mission-events", code],
    queryFn: ({ signal }) => $fetchMissionEvent({ data: { code }, signal }),
    retry: false,
  });

export const starPassQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "star-passes", code],
    queryFn: ({ signal }) => $fetchStarPass({ data: { code }, signal }),
    retry: false,
  });

/** An attendance calendar. */
export const calendarQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "calendars", code],
    queryFn: ({ signal }) => $fetchCalendar({ data: { code }, signal }),
    retry: false,
  });

/** The banners in the lobby. */
export const newsQuery = queryOptions({
  queryKey: ["catalog", "news"],
  queryFn: ({ signal }) => $fetchNews({ signal }),
});

/** The daily and weekly missions. */
export const missionsQuery = queryOptions({
  queryKey: ["catalog", "missions"],
  queryFn: ({ signal }) => $fetchMissions({ signal }),
});

/** Songs, albums, themes and everything else that a mission can be about or give. */
export const missionOptionsQuery = queryOptions({
  queryKey: ["catalog", "mission-options"],
  queryFn: ({ signal }) => $fetchMissionOptions({ signal }),
});

/** A collecting event. */
export const eventQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "events", code],
    queryFn: ({ signal }) => $fetchEvent({ data: { code }, signal }),
    retry: false,
  });

/** Reading the letters out of the samples takes a while, and only has to happen again for other samples. */
export const lettersQuery = (edges: ReadonlyArray<EdgeSource>) => {
  const samples = samplesOf(edges);
  return queryOptions({
    queryKey: ["edge-letters", samples],
    queryFn: () => loadLetters(samples),
    staleTime: Number.POSITIVE_INFINITY,
  });
};

/** Wallpapers, profile pictures, artist packs and offers. */
export const storeQuery = queryOptions({
  queryKey: ["catalog", "store"],
  queryFn: ({ signal }) => $fetchStoreItems({ signal }),
});

export const songsQuery = queryOptions({
  queryKey: ["catalog", "songs"],
  queryFn: ({ signal }) => $fetchSongs({ signal }),
});

export const songQuery = (code: number) =>
  queryOptions({
    queryKey: ["catalog", "songs", code],
    queryFn: ({ signal }) => $fetchSong({ data: { code }, signal }),
    retry: false,
  });

/** The files of a song never change. A new recording has other names. */
export const recordingQuery = ({ audio, easy, normal, hard }: SongDetails) => {
  const files = { audio, easy, normal, hard };
  return queryOptions({
    queryKey: ["recording", files],
    queryFn: () => loadRecording(files),
    staleTime: Number.POSITIVE_INFINITY,
  });
};
