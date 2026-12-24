import { ChangeList } from "@/components/change-list";
import { EmptyRow } from "@/components/empty-row";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { describeAction, describeItems, prizeNames } from "@/lib/describe";
import { formatTime, plural } from "@/lib/format";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { activityQuery } from "@/lib/queries/players";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

/** What admins did, newest first. */
export function ActivityTable({
  filter,
  empty,
}: {
  filter?: Parameters<typeof activityQuery>[0];
  empty: string;
}) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(
    activityQuery(filter),
  );
  const entries = data?.pages.flatMap((page) => page.entries);
  const names = prizeNames(useSuspenseQuery(prizeOptionsQuery).data);

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="w-full rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sm:w-44">Time in Korea</TableHead>
              <TableHead className="sm:w-32">Admin</TableHead>
              <TableHead>What happened</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries?.map(({ id, action, admin, playerId, nickname, createdAt }) => (
              <TableRow key={id} className="align-top">
                <TableCell className="max-sm:whitespace-normal">{formatTime(createdAt)}</TableCell>
                <TableCell>{admin ?? "Former admin"}</TableCell>
                <TableCell className="whitespace-normal">
                  {playerId === null ? (
                    describeAction(action, nickname)
                  ) : (
                    <Link
                      to="/players/$playerId"
                      params={{ playerId }}
                      className="underline-offset-4 hover:underline"
                    >
                      {describeAction(action, nickname)}
                    </Link>
                  )}
                  {action.kind === "gift_sent" ? (
                    <p className="text-muted-foreground">
                      {describeItems(action.items, names)}, “{action.subject}”, for{" "}
                      {plural(action.days, "day")}
                    </p>
                  ) : (
                    "changes" in action && (
                      <div className="pt-1">
                        <ChangeList changes={action.changes} />
                      </div>
                    )
                  )}
                </TableCell>
              </TableRow>
            ))}
            {entries?.length === 0 && <EmptyRow columns={3}>{empty}</EmptyRow>}
          </TableBody>
        </Table>
      </div>
      {hasNextPage && (
        <Button variant="outline" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
          Show older
        </Button>
      )}
    </div>
  );
}
