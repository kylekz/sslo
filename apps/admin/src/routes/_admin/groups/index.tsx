import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { plural } from "@/lib/format";
import { $createGroup } from "@/lib/functions/groups";
import {
  backgroundPicture,
  coverPicture,
  emblemPicture,
  soloLetteringPictures,
} from "@/lib/pictures";
import { artistsQuery, groupsQuery } from "@/lib/queries/content";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GROUP_SIZE } from "@sslo/content/catalog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useState } from "react";

export const Route = createFileRoute("/_admin/groups/")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.query(groupsQuery), queryClient.query(artistsQuery)]),
  component: Groups,
});

function Groups() {
  const groups = useSuspenseQuery(groupsQuery).data;
  const [isMaking, setIsMaking] = useState(false);

  return (
    <Page
      title="Groups"
      description="One for every album, with the artists who are on it. Its cards are played in its songs."
      actions={
        <Button onClick={() => setIsMaking(true)}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New group
        </Button>
      }
    >
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Group</TableHead>
              <TableHead className="text-right">Deck</TableHead>
              <TableHead className="text-right">Themes</TableHead>
              <TableHead className="text-right">Songs</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => (
              <TableRow key={group.code}>
                <TableCell className="max-sm:whitespace-normal">
                  <div className="flex items-center gap-2">
                    <img
                      src={group.emblem}
                      alt=""
                      loading="lazy"
                      className="size-9 shrink-0 rounded-full bg-neutral-700"
                    />
                    <div>
                      <Link
                        to="/groups/$code"
                        params={{ code: group.code }}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {group.name}
                      </Link>
                      <span className="block max-w-96 truncate text-muted-foreground max-sm:hidden">
                        {group.members.join(", ")}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{group.members.length}</TableCell>
                <TableCell className="text-right tabular-nums">{group.themes}</TableCell>
                <TableCell className="text-right tabular-nums">{group.songs}</TableCell>
                <TableCell>
                  {!group.isLive ? (
                    <Badge variant="outline">Not in the game yet</Badge>
                  ) : group.newMembers > 0 ? (
                    <Badge>{plural(group.newMembers, "new member")}</Badge>
                  ) : (
                    <Badge variant="secondary">In the game</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {isMaking && <NewGroup onClose={() => setIsMaking(false)} />}
    </Page>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const id = useId();
  const navigate = Route.useNavigate();
  const artists = useSuspenseQuery(artistsQuery).data;
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<ReadonlyArray<(typeof artists)[number]>>([]);
  const anchor = useComboboxAnchor();
  const isPossible =
    chosen.length === 1 ||
    (chosen.length >= GROUP_SIZE.smallest && chosen.length <= GROUP_SIZE.largest);
  const create = useChange({
    change: async () => {
      const data = new FormData();
      data.set("name", name);
      data.set("emblem", await emblemPicture(name.trim(), undefined));
      data.set("cover", await coverPicture(name.trim(), undefined));
      data.set("background", await backgroundPicture(name.trim(), undefined));
      const [first, ...others] = chosen;
      if (first !== undefined && others.length === 0) {
        data.set("artist", `${first.code}`);
        for (const [field, picture] of Object.entries(await soloLetteringPictures(first.name)))
          data.set(field, picture);
      } else {
        data.set("artists", JSON.stringify(chosen.map(({ code }) => code)));
      }
      return $createGroup({ data });
    },
    onSuccess: (code) => navigate({ to: "/groups/$code", params: { code } }),
  });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New group</DialogTitle>
          <DialogDescription>
            Make one for every album and name it after the album, because each has its own cards,
            songs and members. It comes out once all members have a card in a regular theme that you
            released.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate(undefined);
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                required
                maxLength={30}
                pattern="[^<>]*\S[^<>]*"
                title="Without < and >"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-artists`}>Members</FieldLabel>
              <Combobox
                multiple
                items={artists}
                value={[...chosen]}
                onValueChange={setChosen}
                itemToStringLabel={(artist) => artist.name}
                isItemEqualToValue={(one, other) => one.code === other.code}
              >
                <ComboboxChips ref={anchor}>
                  <ComboboxValue>
                    {(value: typeof artists) =>
                      value.map((artist) => (
                        <ComboboxChip key={artist.code}>{artist.name}</ComboboxChip>
                      ))
                    }
                  </ComboboxValue>
                  <ComboboxChipsInput id={`${id}-artists`} placeholder="Add an artist" />
                </ComboboxChips>
                <ComboboxContent anchor={anchor}>
                  <ComboboxEmpty>No artist has that name.</ComboboxEmpty>
                  <ComboboxList>
                    {(artist: (typeof artists)[number]) => (
                      <ComboboxItem key={artist.code} value={artist}>
                        {artist.name}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              <FieldDescription>
                3 to 12 artists, or a single one for a solo group with three cards. Someone who is
                not in the list has to be added on the page{" "}
                <Link to="/artists" className="underline underline-offset-4">
                  Artists
                </Link>{" "}
                first.
              </FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isPossible || create.isPending}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
