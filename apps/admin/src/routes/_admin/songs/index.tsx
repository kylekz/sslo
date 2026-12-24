import { Page } from "@/components/page";
import { SongFacts, SongFiles } from "@/components/song-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { formatLength, formatNumber } from "@/lib/format";
import { $createSong } from "@/lib/functions/songs";
import { groupsQuery, songsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { sortFiles } from "@/lib/song-files";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useState } from "react";

export const Route = createFileRoute("/_admin/songs/")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.query(songsQuery), queryClient.query(groupsQuery)]),
  component: Songs,
});

function Songs() {
  const songs = useSuspenseQuery(songsQuery).data;
  const [isMaking, setIsMaking] = useState(false);

  return (
    <Page
      title="Songs"
      description="What players play. Each song belongs to a group, whose cards they use for it."
      actions={
        <Button onClick={() => setIsMaking(true)}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New song
        </Button>
      }
    >
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Song</TableHead>
              <TableHead className="text-right">Length</TableHead>
              <TableHead className="text-right max-sm:hidden">Easy</TableHead>
              <TableHead className="text-right max-sm:hidden">Normal</TableHead>
              <TableHead className="text-right max-sm:hidden">Hard</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {songs.map((song) => (
              <TableRow key={song.code}>
                <TableCell className="whitespace-normal">
                  <Link
                    to="/songs/$code"
                    params={{ code: song.code }}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {song.name}
                  </Link>
                  <span className="block text-muted-foreground">{song.group}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatLength(song.seconds)}
                </TableCell>
                {song.notes.map((notes, level) => (
                  <TableCell key={level} className="text-right tabular-nums max-sm:hidden">
                    {formatNumber(notes)}
                  </TableCell>
                ))}
                <TableCell>
                  {!song.isLive ? (
                    <Badge variant="outline">Not in the game yet</Badge>
                  ) : song.isHidden ? (
                    <Badge variant="outline">Hidden</Badge>
                  ) : (
                    <Badge variant="secondary">In the game</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {isMaking && <NewSong onClose={() => setIsMaking(false)} />}
    </Page>
  );
}

function NewSong({ onClose }: { onClose: () => void }) {
  const id = useId();
  const groups = useSuspenseQuery(groupsQuery).data;
  const [files, setFiles] = useState<ReturnType<typeof sortFiles>>();
  const create = useChange({
    change: (data: FormData) => $createSong({ data }),
    onSuccess: (result) => {
      if (report(result, "Saved to the draft.")) onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New song</DialogTitle>
          <DialogDescription>
            In a terminal, sslo song make cuts the audio and makes the first beatmaps. You can
            change those here afterwards.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            for (const [kind, file] of files?.found ?? []) form.set(kind, file);
            create.mutate(form);
          }}
        >
          <FieldGroup>
            <SongFacts />
            <Field>
              <FieldLabel htmlFor={`${id}-group`}>Group</FieldLabel>
              <NativeSelect id={`${id}-group`} name="group" className="w-full">
                {groups.toReversed().map((group) => (
                  <NativeSelectOption key={group.code} value={group.code}>
                    {group.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <SongFiles files={files} onPick={setFiles} />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={files?.missing.length !== 0 || create.isPending}>
              Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
