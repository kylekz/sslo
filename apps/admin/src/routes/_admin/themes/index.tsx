import { Page } from "@/components/page";
import { ReleasePictures } from "@/components/release-pictures";
import { ThemeLookForm } from "@/components/theme-look-form";
import { Badge } from "@/components/ui/badge";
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
import { framesQuery, themesQuery } from "@/lib/queries/content";
import { PlusSignIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/_admin/themes/")({
  loader: ({ context }) => context.queryClient.query(framesQuery),
  component: Themes,
});

function Themes() {
  const releases = useSuspenseQuery(themesQuery).data;
  const navigate = Route.useNavigate();
  const [text, setText] = useState("");
  const [isMaking, setIsMaking] = useState(false);
  const create = useChange({
    change: (data: FormData) => $createTheme({ data }),
    onSuccess: (code) => navigate({ to: "/themes/$code", params: { code } }),
  });
  const shown = releases.filter(({ name, group }) =>
    `${name} ${group}`.toLowerCase().includes(text.trim().toLowerCase()),
  );

  return (
    <Page
      title="Themes"
      description="Limited themes of the original game, and your own. Put them on the schedule to sell them."
      actions={
        <Button onClick={() => setIsMaking(true)}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New theme
        </Button>
      }
    >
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
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Theme</TableHead>
              <TableHead className="text-right">Cards</TableHead>
              <TableHead className="max-sm:hidden">First sold</TableHead>
              <TableHead>Origin</TableHead>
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
                <TableCell className="text-right tabular-nums">{release.cards}</TableCell>
                <TableCell className="max-sm:hidden">
                  {release.isPublished ? formatDate(release.releasedAt) : "Never"}
                </TableCell>
                <TableCell>
                  {release.isCustom ? (
                    <Badge variant={release.isPublished ? "default" : "outline"}>
                      {release.isPublished ? "Custom" : "Custom, not published"}
                    </Badge>
                  ) : (
                    <Badge variant="secondary">Original</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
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
          <ThemeLookForm
            submitLabel="Create"
            isPending={create.isPending}
            onSubmit={(form) => create.mutate(form)}
          >
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          </ThemeLookForm>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
