import { $fetchContent, $fetchGame, $fetchPublications } from "@/lib/functions/content";
import { $fetchFrames, $fetchTheme, $fetchThemes } from "@/lib/functions/themes";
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

/** Every limited theme, original or custom. */
export const themesQuery = queryOptions({
  queryKey: ["themes"],
  queryFn: ({ signal }) => $fetchThemes({ signal }),
});

export const themeQuery = (code: number) =>
  queryOptions({
    queryKey: ["themes", code],
    queryFn: ({ signal }) => $fetchTheme({ data: { code }, signal }),
    // A theme that was just deleted does not come back by asking again
    retry: false,
  });

/** The card edges to choose from, which are the ones of the original themes. */
export const framesQuery = queryOptions({
  queryKey: ["frames"],
  queryFn: ({ signal }) => $fetchFrames({ signal }),
  staleTime: Number.POSITIVE_INFINITY,
});
