import { ActivityTable } from "@/components/activity-table";
import { EmptyRow } from "@/components/empty-row";
import { GiftForm } from "@/components/gift-form";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { describeCause, describeLeague } from "@/lib/describe";
import { formatChange, formatDate, formatNumber, formatTime } from "@/lib/format";
import { $sendGift } from "@/lib/functions/players";
import { numberParam } from "@/lib/number-param";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { activityQuery, balanceHistoryQuery, playerQuery } from "@/lib/queries/players";
import type { GiftRequest } from "@/lib/server/gifts.server";
import { GiftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GRADE_LETTERS } from "@sslo/content/catalog";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/players/$playerId")({
  params: {
    parse: ({ playerId }) => ({ playerId: numberParam(playerId) }),
    stringify: ({ playerId }) => ({ playerId: `${playerId}` }),
  },
  loader: ({ context: { queryClient }, params: { playerId } }) =>
    Promise.all([
      queryClient.query(playerQuery(playerId)),
      queryClient.query(prizeOptionsQuery),
      queryClient.infiniteQuery(balanceHistoryQuery(playerId)),
      queryClient.infiniteQuery(activityQuery({ playerId })),
    ]),
  notFoundComponent: () => (
    <Page title="Players">
      <p>There is no player with this number.</p>
    </Page>
  ),
  component: PlayerPage,
});

const CURRENCIES = {
  diamond: "diamond",
  rhythm_point: "rhythm point",
  headphone: "headphone",
} as const;

function PlayerPage() {
  const { playerId } = Route.useParams();
  const player = useSuspenseQuery(playerQuery(playerId)).data;
  const [isGiving, setIsGiving] = useState(false);
  const name = player.nickname ?? "No nickname yet";

  return (
    <Page
      title={name}
      description={`Player ${player.id}`}
      actions={
        player.nickname !== null && (
          <Button onClick={() => setIsGiving(true)}>
            <HugeiconsIcon icon={GiftIcon} strokeWidth={2} data-icon="inline-start" />
            Send a gift
          </Button>
        )
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Facts
          title="Belongings"
          facts={[
            ["Diamonds", formatNumber(player.diamonds)],
            ["Rhythm points", formatNumber(player.rhythmPoints)],
            ["Headphones", formatNumber(player.headphones)],
            ["Theme exchangers", formatNumber(player.themeChangers)],
            ["Cards", `${formatNumber(player.cards)} of ${formatNumber(player.cardSlots)}`],
            [
              "Grades",
              player.grades
                .map(({ grade, count }) => `${count} ${GRADE_LETTERS[grade]}`)
                .join(", ") || "None",
            ],
          ]}
        />
        <Facts
          title="Account"
          facts={[
            ["Member ID", player.username ?? "Guest"],
            [
              "Email",
              player.username === null
                ? "None"
                : player.isEmailVerified
                  ? "Confirmed"
                  : "Not confirmed",
            ],
            ["Joined", formatDate(player.createdAt)],
            [
              "Last login",
              player.lastLoginAt === null ? "Not lately" : formatTime(player.lastLoginAt),
            ],
            ["League", describeLeague(player.leagueClass)],
            ["Songs cleared", formatNumber(player.songsCleared)],
            ["Waiting in the mailbox", formatNumber(player.waitingMail)],
          ]}
        />
      </div>
      <h2 className="pt-2 text-sm font-medium">What changed their balance</h2>
      <BalanceHistory playerId={playerId} />
      <h2 className="pt-2 text-sm font-medium">Gifts from the team</h2>
      <ActivityTable filter={{ playerId }} empty="No admin has sent them a gift." />
      <GiftDialog
        playerId={playerId}
        name={name}
        isOpen={isGiving}
        onClose={() => setIsGiving(false)}
      />
    </Page>
  );
}

function Facts({
  title,
  facts,
}: {
  title: string;
  facts: ReadonlyArray<readonly [name: string, value: ReactNode]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          {facts.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="text-right tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function BalanceHistory({ playerId }: { playerId: number }) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(
    balanceHistoryQuery(playerId),
  );
  const entries = data?.pages.flatMap((page) => page.entries);

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="w-full rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sm:w-44">Time in Korea</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead className="text-right">Change</TableHead>
              <TableHead className="text-right">Left after</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries?.map(({ id, currency, change, left, cause, createdAt }) => (
              <TableRow key={id}>
                <TableCell className="max-sm:whitespace-normal">{formatTime(createdAt)}</TableCell>
                <TableCell className="max-sm:whitespace-normal">{describeCause(cause)}</TableCell>
                <TableCell className="text-right tabular-nums max-sm:whitespace-normal">
                  {formatChange(change)} {CURRENCIES[currency]}
                  {Math.abs(change) === 1 ? "" : "s"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(left)}</TableCell>
              </TableRow>
            ))}
            {entries?.length === 0 && <EmptyRow columns={4}>Nothing has changed yet.</EmptyRow>}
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

function GiftDialog({
  playerId,
  name,
  isOpen,
  onClose,
}: {
  playerId: number;
  name: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const send = useChange({
    change: (gift: GiftRequest) => $sendGift({ data: { playerId, gift } }),
    onSuccess: (result) => {
      if (result !== "sent") return;
      toast.success(`Sent. It is in ${name}'s mailbox.`);
      onClose();
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(isNowOpen) => !isNowOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send {name} a gift</DialogTitle>
          <DialogDescription>
            It arrives in their mailbox at once and cannot be taken back.
          </DialogDescription>
        </DialogHeader>
        <GiftForm
          submitLabel="Send gift"
          isPending={send.isPending}
          error={send.data === "no_such_player" && "This player no longer exists."}
          onSubmit={(gift) => send.mutate(gift)}
        >
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        </GiftForm>
      </DialogContent>
    </Dialog>
  );
}
