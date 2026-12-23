import { Page } from "@/components/page";
import { ReleasePictures } from "@/components/release-pictures";
import { StatusBadge } from "@/components/status-badge";
import { ThemeForm } from "@/components/theme-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { formatDate } from "@/lib/format";
import { $createTheme } from "@/lib/functions/themes";
import { edgesQuery, groupsQuery, themesQuery } from "@/lib/queries/content";
import type { Release } from "@/lib/server/themeLibrary.server";
import { PlusSignIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

/** The kinds of themes the list can be narrowed down to. */
const FILTERS = {
  all: { label: "All themes", matches: () => true },
  new: { label: "Not in the game yet", matches: ({ status }) => status !== "live" },
  limited: { label: "Limited", matches: ({ isLimited }) => isLimited },
  regular: { label: "Regular", matches: ({ isLimited }) => !isLimited },
} satisfies Record<string, { label: string; matches: (release: Release) => boolean }>;
type Filter = keyof typeof FILTERS;

const isFilter = (value: string): value is Filter => value in FILTERS;

export const Route = createFileRoute("/_admin/themes/")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.query(groupsQuery), queryClient.query(edgesQuery)]),
  component: Themes,
});

function Themes() {
  const releases = useSuspenseQuery(themesQuery).data;
  const navigate = Route.useNavigate();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [isMaking, setIsMaking] = useState(false);
  const create = useChange({
    change: (data: FormData) => $createTheme({ data }),
    onSuccess: (code) => navigate({ to: "/themes/$code", params: { code } }),
  });
  const shown = releases.filter(
    (release) =>
      FILTERS[filter].matches(release) &&
      `${release.name} ${release.group}`.toLowerCase().includes(text.trim().toLowerCase()),
  );

  return (
    <Page
      title="Themes"
      description="Sets of cards for the members of a group. Regular ones are in every pack, and limited ones on the schedule."
      actions={
        <Button onClick={() => setIsMaking(true)}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New theme
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2">
        <InputGroup className="max-w-sm">
          <InputGroupAddon>
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search themes"
            placeholder="Theme or group"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </InputGroup>
        <NativeSelect
          aria-label="Kind of theme"
          value={filter}
          onChange={({ target: { value } }) => isFilter(value) && setFilter(value)}
        >
          {Object.entries(FILTERS).map(([value, { label }]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Theme</TableHead>
              <TableHead className="max-sm:hidden">Kind</TableHead>
              <TableHead className="text-right">Cards</TableHead>
              <TableHead className="max-sm:hidden">Since</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((release) => (
              <TableRow key={release.id}>
                <TableCell className="max-sm:whitespace-normal">
                  <div className="flex items-center gap-2">
                    <ReleasePictures pictures={release.pictures} size="small" />
                    <div>
                      {release.themes.map(({ code, name }) => (
                        <Link
                          key={code}
                          to="/themes/$code"
                          params={{ code }}
                          className="block font-medium underline-offset-4 hover:underline"
                        >
                          {name}
                        </Link>
                      ))}
                      <span className="text-muted-foreground">{release.group}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="max-sm:hidden">
                  {release.isLimited ? "Limited" : "Regular"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{release.cards}</TableCell>
                <TableCell className="max-sm:hidden">
                  {release.releasedAt === null ? "" : formatDate(release.releasedAt)}
                </TableCell>
                <TableCell>
                  <StatusBadge status={release.status} />
                </TableCell>
              </TableRow>
            ))}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No theme matches that.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Dialog open={isMaking} onOpenChange={setIsMaking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New theme</DialogTitle>
            <DialogDescription>
              You add the card pictures next. Nobody sees it until you publish it.
            </DialogDescription>
          </DialogHeader>
          <ThemeForm
            submitLabel="Create"
            isPending={create.isPending}
            onSubmit={(form) => create.mutate(form)}
          >
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          </ThemeForm>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
