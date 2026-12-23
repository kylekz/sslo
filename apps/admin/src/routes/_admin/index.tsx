import { Page } from "@/components/page";
import { ReleasePictures } from "@/components/release-pictures";
import { ThemeDialog } from "@/components/theme-dialog";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { releaseName } from "@/lib/describe";
import { formatDay, formatLastDay } from "@/lib/format";
import { $removeTheme } from "@/lib/functions/content";
import { contentQuery, gameQuery } from "@/lib/queries/content";
import { MoreHorizontalIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { GameContent, ScheduledTheme } from "@sslo/content/GameContent";
import { dayAt } from "@sslo/content/koreanDays";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { VariantProps } from "class-variance-authority";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/")({ component: Schedule });

type Row = {
  readonly theme: ScheduledTheme;
  readonly status: "on" | "planned" | "ended" | "added" | "moved" | "removed";
};

const STATUS = {
  on: { label: "On now", variant: "default" },
  planned: { label: "Planned", variant: "secondary" },
  ended: { label: "Ended", variant: "ghost" },
  added: { label: "Not published", variant: "outline" },
  moved: { label: "New days not published", variant: "outline" },
  removed: { label: "Removal not published", variant: "outline" },
} as const satisfies Record<
  Row["status"],
  { readonly label: string; readonly variant: VariantProps<typeof badgeVariants>["variant"] }
>;

/** Everything in the draft, plus what is still live until its removal is published. */
const rowsOf = (live: GameContent, draft: GameContent, today: string): ReadonlyArray<Row> => {
  const statusOf = (theme: ScheduledTheme): Row["status"] => {
    if (theme.endsOn <= today) return "ended";
    const published = live.themes.find(({ id }) => id === theme.id);
    if (published === undefined) return "added";
    if (published.startsOn !== theme.startsOn || published.endsOn !== theme.endsOn) return "moved";
    return theme.startsOn <= today ? "on" : "planned";
  };
  const kept = new Set(draft.themes.map(({ id }) => id));
  return [
    ...draft.themes.map((theme) => ({ theme, status: statusOf(theme) })),
    ...live.themes
      .filter(({ id }) => !kept.has(id))
      .map((theme) => ({ theme, status: "removed" as const })),
  ].toSorted((one, other) => one.theme.startsOn.localeCompare(other.theme.startsOn));
};

function Schedule() {
  const game = useSuspenseQuery(gameQuery).data;
  const { live, draft, now } = useSuspenseQuery(contentQuery).data;
  const [showsEnded, setShowsEnded] = useState(false);
  const [dialog, setDialog] = useState<{ readonly theme?: ScheduledTheme }>();
  const remove = useChange({
    change: (theme: ScheduledTheme) => $removeTheme({ data: { id: theme.id } }),
    onSuccess: () => toast.success("Removed from the draft."),
  });

  const rows = rowsOf(live, draft, dayAt(now));
  const ended = rows.filter(({ status }) => status === "ended").length;
  const shown = showsEnded ? rows : rows.filter(({ status }) => status !== "ended");
  const addButton = (
    <Button onClick={() => setDialog({})}>
      <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
      Add theme
    </Button>
  );

  return (
    <Page
      title="Schedule"
      description="Limited themes are sold in the shop's limited packs while they are on."
      actions={addButton}
    >
      {shown.length === 0 ? (
        <Empty className="flex-none border">
          <EmptyHeader>
            <EmptyTitle>No limited themes are planned</EmptyTitle>
            <EmptyDescription>
              Bring one back, and its packs show up in the shop on the days you pick.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{addButton}</EmptyContent>
        </Empty>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Theme</TableHead>
                <TableHead>Days</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map(({ theme, status }) => {
                const release = game.releases.find(({ code }) => code === theme.release);
                return (
                  <TableRow key={theme.id}>
                    <TableCell className="max-sm:whitespace-normal">
                      <div className="flex items-center gap-2 font-medium">
                        {release && <ReleasePictures release={release} size="small" />}
                        <div>
                          {releaseName(game, theme.release)}
                          <span className="block font-normal text-muted-foreground">
                            {release?.group}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-sm:whitespace-normal">
                      {formatDay(theme.startsOn)} to {formatLastDay(theme.endsOn)}
                    </TableCell>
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
                                aria-label={`Actions for ${releaseName(game, theme.release)}`}
                              />
                            }
                          >
                            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setDialog({ theme })}>
                              Change days
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => remove.mutate(theme)}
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
            </TableBody>
          </Table>
        </div>
      )}
      {ended > 0 && (
        <Button
          variant="link"
          className="self-start"
          onClick={() => setShowsEnded((isShown) => !isShown)}
        >
          {showsEnded ? "Hide ended themes" : `Show ${ended} ended`}
        </Button>
      )}
      {dialog && <ThemeDialog theme={dialog.theme} onClose={() => setDialog(undefined)} />}
    </Page>
  );
}
