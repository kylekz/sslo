import { $fetchContent, $fetchGame, $fetchPublications } from "@/lib/functions/content";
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
