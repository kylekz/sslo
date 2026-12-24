import { $fetchContent, $fetchGame, $fetchPublications } from "@/lib/functions/content";
import { $fetchEdges } from "@/lib/functions/edges";
import { $fetchArtists, $fetchGroup, $fetchGroups } from "@/lib/functions/groups";
import { $fetchSong, $fetchSongs } from "@/lib/functions/songs";
import { $fetchTheme, $fetchThemes } from "@/lib/functions/themes";
import { loadRecording } from "@/lib/song-files";
import type { SongDetails } from "@sslo/content/catalog";
import { queryOptions } from "@tanstack/react-query";

export const gameQuery = queryOptions({
  queryKey: ["game"],
  queryFn: ({ signal }) => $fetchGame({ signal }),
  staleTime: Number.POSITIVE_INFINITY,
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
export const recordingQuery = (details: SongDetails) =>
  queryOptions({
    queryKey: ["recording", details],
    queryFn: () => loadRecording(details),
    staleTime: Number.POSITIVE_INFINITY,
  });
