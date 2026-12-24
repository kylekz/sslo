import { EmptyRow } from "@/components/empty-row";
import { EventDialog } from "@/components/event-dialog";
import { Page } from "@/components/page";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { describeTimes, eventName } from "@/lib/describe";
import { $removeEvent } from "@/lib/functions/events";
import { contentQuery, eventsQuery } from "@/lib/queries/content";
import { MoreHorizontalIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type EventRun, isRunning } from "@sslo/content/events";
import type { GameContent } from "@sslo/content/GameContent";
import { momentOf } from "@sslo/content/koreanDays";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { VariantProps } from "class-variance-authority";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/events/")({ component: Events });

type Row = {
  readonly run: EventRun;
  readonly status: "on" | "planned" | "ended" | "added" | "moved" | "removed";
};

const STATUS = {
  on: { label: "On now", variant: "default" },
  planned: { label: "Planned", variant: "secondary" },
  ended: { label: "Ended", variant: "ghost" },
  added: { label: "Not published", variant: "outline" },
  moved: { label: "New dates not published", variant: "outline" },
  removed: { label: "Removal not published", variant: "outline" },
} as const satisfies Record<
  Row["status"],
  { readonly label: string; readonly variant: VariantProps<typeof badgeVariants>["variant"] }
>;

/** Everything in the draft, plus what is still live until its removal is published. The newest comes first. */
const rowsOf = (live: GameContent, draft: GameContent, now: number): ReadonlyArray<Row> => {
  const statusOf = (run: EventRun): Row["status"] => {
    const published = live.events.find(({ id }) => id === run.id);
    if (published === undefined) return "added";
    if (published.startsAt !== run.startsAt || published.endsAt !== run.endsAt) return "moved";
    if (momentOf(run.endsAt) <= now) return "ended";
    return isRunning(run, now) ? "on" : "planned";
  };
  const kept = new Set(draft.events.map(({ id }) => id));
  return [
    ...draft.events.map((run) => ({ run, status: statusOf(run) })),
    ...live.events
      .filter(({ id }) => !kept.has(id))
      .map((run) => ({ run, status: "removed" as const })),
  ].toSorted((one, other) => other.run.startsAt.localeCompare(one.run.startsAt));
};

function Events() {
  const events = useSuspenseQuery(eventsQuery).data;
  const { live, draft, now } = useSuspenseQuery(contentQuery).data;
  const [dialog, setDialog] = useState<{ readonly run?: EventRun; readonly code?: number }>();
  const remove = useChange({
    change: (run: EventRun) => $removeEvent({ data: { id: run.id } }),
    onSuccess: () => toast.success("Removed from the draft."),
  });
  const rows = rowsOf(live, draft, now);

  return (
    <Page
      title="Events"
      description="Players collect an item in songs while an event is on, and open boxes with it."
      actions={
        <div className="flex gap-2">
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to="/events/collecting/new" />}
          >
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
            New event
          </Button>
          <Button onClick={() => setDialog({})}>Run an event</Button>
        </div>
      }
    >
      <h2 className="font-medium">Schedule</h2>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead>Dates, in Korean time</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ run, status }) => {
              const name = eventName({ events }, run);
              const event = events.find(({ code }) => code === run.event);
              return (
                <TableRow key={run.id}>
                  <TableCell className="max-sm:whitespace-normal">
                    <div className="flex items-center gap-2 font-medium">
                      {event && (
                        <img
                          src={event.itemPicture}
                          alt=""
                          className="size-10 rounded-md bg-neutral-800 object-none"
                        />
                      )}
                      {name}
                    </div>
                  </TableCell>
                  <TableCell className="max-sm:whitespace-normal">{describeTimes(run)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {status !== "removed" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Actions for ${name}`}
                            />
                          }
                        >
                          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setDialog({ run })}>
                            Change dates
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => remove.mutate(run)}
                          >
                            Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {rows.length === 0 && (
              <EmptyRow columns={4}>
                No event has run yet. Run one, and players see it after the next publication.
              </EmptyRow>
            )}
          </TableBody>
        </Table>
      </div>
      <h2 className="font-medium">All events</h2>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead className="max-sm:hidden">Banner</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map(({ code, name, item, isOriginal, itemPicture, banner }) => (
              <TableRow key={code}>
                <TableCell className="whitespace-normal">
                  <div className="flex items-center gap-2">
                    <img
                      src={itemPicture}
                      alt={item}
                      loading="lazy"
                      className="size-10 rounded-md bg-neutral-800 object-none"
                    />
                    <div>
                      <Link
                        to="/events/collecting/$code"
                        params={{ code }}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {name}
                      </Link>
                      <span className="block text-muted-foreground">
                        {isOriginal ? "From the original game" : "Made here"}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="max-sm:hidden">
                  {banner === null ? (
                    <Badge variant="outline">Needs a banner</Badge>
                  ) : (
                    <img src={banner} alt="" loading="lazy" className="h-12 rounded-md" />
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={banner === null}
                    onClick={() => setDialog({ code })}
                  >
                    Run
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {dialog && (
        <EventDialog run={dialog.run} code={dialog.code} onClose={() => setDialog(undefined)} />
      )}
    </Page>
  );
}
