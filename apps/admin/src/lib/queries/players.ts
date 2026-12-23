import {
  $countPlayers,
  $fetchActivity,
  $fetchBalanceHistory,
  $fetchPlayer,
  $searchPlayers,
} from "@/lib/functions/players";
import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";

/** The ID or time of the last entry on the page before, which the first page does not have. */
type Cursor = number | undefined;
const FIRST_PAGE: Cursor = undefined;

export const playersQuery = (text: string) =>
  queryOptions({
    queryKey: ["players", "search", text],
    queryFn: ({ signal }) => $searchPlayers({ data: { text }, signal }),
    placeholderData: keepPreviousData,
  });

export const playerQuery = (id: number) =>
  queryOptions({
    queryKey: ["players", id],
    queryFn: ({ signal }) => $fetchPlayer({ data: { id }, signal }),
  });

export const balanceHistoryQuery = (playerId: number) =>
  infiniteQueryOptions({
    queryKey: ["players", playerId, "history"],
    queryFn: ({ signal, pageParam }: { signal: AbortSignal; pageParam: Cursor }) =>
      $fetchBalanceHistory({ data: { playerId, before: pageParam }, signal }),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: ({ entries, hasMore }) => (hasMore ? entries.at(-1)?.id : undefined),
  });

export const playerCountQuery = queryOptions({
  queryKey: ["players", "count"],
  queryFn: ({ signal }) => $countPlayers({ signal }),
});

export const activityQuery = (filter: { kind?: "gift_sent"; playerId?: number } = {}) =>
  infiniteQueryOptions({
    queryKey: ["activity", filter],
    queryFn: ({ signal, pageParam }: { signal: AbortSignal; pageParam: Cursor }) =>
      $fetchActivity({ data: { ...filter, before: pageParam }, signal }),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: ({ entries, hasMore }) => (hasMore ? entries.at(-1)?.createdAt : undefined),
  });
