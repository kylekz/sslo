import { ConfirmButton } from "@/components/confirm-button";
import { Page } from "@/components/page";
import { PictureInput } from "@/components/picture-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
import { plural } from "@/lib/format";
import {
  $addMember,
  $changeGroup,
  $deleteGroup,
  $moveMember,
  $moveSong,
  $putMemberPictures,
  $removeMember,
} from "@/lib/functions/groups";
import {
  backgroundPicture,
  coverPicture,
  emblemPicture,
  letteringPicture,
  placeholderPictures,
  portraitPicture,
} from "@/lib/pictures";
import { artistsQuery, groupQuery, groupsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { GroupDetails } from "@/lib/server/groupLibrary.server";
import { MoreHorizontalIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GROUP_SIZE } from "@sslo/content/catalog";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useId, useState } from "react";

export const Route = createFileRoute("/_admin/groups/$code")({
  params: {
    parse: ({ code }) => {
      if (!/^\d{1,9}$/.test(code)) throw notFound();
      return { code: Number(code) };
    },
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([
      queryClient.query(groupQuery(code)),
      queryClient.query(groupsQuery),
      queryClient.query(artistsQuery),
    ]),
  notFoundComponent: () => (
    <Page title="Groups">
      <p>There is no group with this number.</p>
    </Page>
  ),
  component: GroupPage,
});

function GroupPage() {
  const { code } = Route.useParams();
  const group = useSuspenseQuery(groupQuery(code)).data;

  return (
    <Page
      title={group.name}
      description={
        group.songs.length === 0
          ? "No song belongs to this group yet, so its cards can be collected but not played."
          : `Its cards are played in ${plural(group.songs.length, "song")}.`
      }
    >
      <Look key={group.name} group={group} />
      <Members group={group} />
      <Themes group={group} />
      <Songs group={group} />
    </Page>
  );
}

function Look({ group }: { group: GroupDetails }) {
  const id = useId();
  const navigate = Route.useNavigate();
  const [name, setName] = useState(group.name);
  const change = useChange({
    change: async (pictures: {
      readonly emblem?: File;
      readonly cover?: File;
      readonly background?: File;
    }) => {
      const data = new FormData();
      data.set("code", `${group.code}`);
      data.set("name", name.trim());
      if (pictures.emblem) data.set("emblem", await emblemPicture(name, pictures.emblem));
      if (pictures.cover) data.set("cover", await coverPicture(name, pictures.cover));
      if (pictures.background)
        data.set("background", await backgroundPicture(name, pictures.background));
      return $changeGroup({ data });
    },
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteGroup({ data: { code: group.code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/groups" });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Look</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            change.mutate({});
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
            <div className="flex flex-wrap gap-4">
              <Field className="w-auto">
                <FieldLabel>Emblem</FieldLabel>
                <PictureInput
                  label="Emblem"
                  picture={group.emblem}
                  isPending={change.isPending}
                  className="size-24! rounded-full bg-neutral-700"
                  onPick={(emblem) => change.mutate({ emblem })}
                />
              </Field>
              <Field className="w-auto">
                <FieldLabel>Picture in the card book</FieldLabel>
                <PictureInput
                  label="Picture in the card book"
                  picture={group.cover}
                  isPending={change.isPending}
                  className="aspect-[480/264] h-24 w-auto!"
                  onPick={(cover) => change.mutate({ cover })}
                />
              </Field>
              <Field className="w-auto">
                <FieldLabel>Background of its songs</FieldLabel>
                <PictureInput
                  label="Background of its songs"
                  picture={group.background}
                  isPending={change.isPending}
                  className="aspect-video h-24 w-auto!"
                  onPick={(background) => change.mutate({ background })}
                />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={change.isPending}>
                Save
              </Button>
              {!group.isLive && (
                <ConfirmButton
                  label="Delete group"
                  title={`Delete ${group.name}?`}
                  description="This only works while it has no themes. It cannot be undone."
                  isPending={remove.isPending}
                  onConfirm={() => remove.mutate(undefined)}
                />
              )}
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

function Members({ group }: { group: GroupDetails }) {
  const [isAdding, setIsAdding] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Members</CardTitle>
        <CardDescription>
          A deck has one place for each of them, in this order. The grey picture stands for a card
          the player does not have. Click a picture to replace it with a photo. Set the emblem
          first, because grey pictures show it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
        {group.members.map((member, index) => (
          <Member
            key={member.code}
            member={member}
            emblem={group.emblem}
            index={index}
            isLast={index === group.members.length - 1}
            canMove={!group.isSolo}
          />
        ))}
      </CardContent>
      {!group.isSolo && group.members.length < GROUP_SIZE.largest && (
        <CardFooter>
          <Button variant="outline" onClick={() => setIsAdding(true)}>
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
            Add member
          </Button>
        </CardFooter>
      )}
      {isAdding && <AddMember group={group} onClose={() => setIsAdding(false)} />}
    </Card>
  );
}

function Member({
  member,
  emblem,
  index,
  isLast,
  canMove,
}: {
  member: GroupDetails["members"][number];
  emblem: string;
  index: number;
  isLast: boolean;
  /** Solo artists always have the same three places. */
  canMove: boolean;
}) {
  const { code, name, artistName, position } = member;
  const upload = useChange({
    change: async (photo: { readonly portrait?: File; readonly placeholder?: File }) => {
      const data = new FormData();
      data.set("code", `${code}`);
      if (photo.portrait) data.set("portrait", await portraitPicture(photo.portrait));
      if (photo.placeholder) {
        const { small, large } = await placeholderPictures(
          photo.placeholder,
          artistName,
          emblem,
          position,
        );
        data.set("smallPlaceholder", small);
        data.set("largePlaceholder", large);
      }
      if (position !== undefined && member.hasPlainName)
        data.set("lettering", await letteringPicture(artistName, position));
      return $putMemberPictures({ data });
    },
    onSuccess: (result) => report(result),
  });
  const move = useChange({
    change: (position: number) => $moveMember({ data: { code, position } }),
    onSuccess: (result) => report(result),
  });
  const remove = useChange({
    change: () => $removeMember({ data: { code } }),
    onSuccess: (result) => report(result),
  });

  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-6 items-center gap-2">
        <h2 className="truncate font-medium">{name}</h2>
        {!member.isLive && <Badge variant="outline">New</Badge>}
        {canMove && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto"
                  aria-label={`Actions for ${name}`}
                />
              }
            >
              <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={index === 0} onClick={() => move.mutate(index - 1)}>
                Move forward
              </DropdownMenuItem>
              <DropdownMenuItem disabled={isLast} onClick={() => move.mutate(index + 1)}>
                Move back
              </DropdownMenuItem>
              {!member.isLive && (
                <DropdownMenuItem variant="destructive" onClick={() => remove.mutate(undefined)}>
                  Remove with all cards
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <div className="flex items-end gap-2">
        <PictureInput
          label={`Empty place of ${name}`}
          picture={member.placeholder}
          isPending={upload.isPending}
          className="aspect-[226/318] w-24"
          onPick={(placeholder) => upload.mutate({ placeholder })}
        />
        <PictureInput
          label={`Headshot of ${name}`}
          picture={member.portrait}
          isPending={upload.isPending}
          className="size-14 rounded-full"
          onPick={(portrait) => upload.mutate({ portrait })}
        />
      </div>
    </section>
  );
}

function AddMember({ group, onClose }: { group: GroupDetails; onClose: () => void }) {
  const id = useId();
  const artists = useSuspenseQuery(artistsQuery).data;
  const taken = new Set(group.members.map(({ artist }) => artist));
  const free = artists.filter((artist) => !taken.has(artist.code));
  const [artist, setArtist] = useState(free[0]?.code);
  const [position, setPosition] = useState(group.members.length);
  const add = useChange({
    change: (chosen: number) =>
      $addMember({ data: { group: group.code, artist: chosen, position } }),
    onSuccess: (result) => {
      if (report(result, "Added to the draft.")) onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a member to {group.name}</DialogTitle>
          <DialogDescription>
            {group.isLive
              ? "Joins the game with the first card in a regular theme of this group. Every player then gets that card, so that no deck has an empty place."
              : "The group comes out once every member has a card in a regular theme."}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}-artist`}>Artist</FieldLabel>
            <NativeSelect
              id={`${id}-artist`}
              className="w-full"
              value={artist}
              onChange={(event) => setArtist(Number(event.target.value))}
            >
              {free.map(({ code, name }) => (
                <NativeSelectOption key={code} value={code}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>
              Someone who is not in the list has to be added on the page{" "}
              <Link to="/artists" className="underline underline-offset-4">
                Artists
              </Link>{" "}
              first.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-position`}>Place</FieldLabel>
            <NativeSelect
              id={`${id}-position`}
              className="w-full"
              value={position}
              onChange={(event) => setPosition(Number(event.target.value))}
            >
              <NativeSelectOption value={0}>First</NativeSelectOption>
              {group.members.map(({ code, name }, index) => (
                <NativeSelectOption key={code} value={index + 1}>
                  After {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={artist === undefined || add.isPending}
            onClick={() => artist !== undefined && add.mutate(artist)}
          >
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Themes({ group }: { group: GroupDetails }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Themes</CardTitle>
        <CardDescription>
          Members can be missing from a theme. The game then shows it with fewer cards.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Theme</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead className="text-right">Members</TableHead>
              <TableHead>Without a card</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.themes.map((theme) => (
              <TableRow key={theme.code}>
                <TableCell>
                  <Link
                    to="/themes/$code"
                    params={{ code: theme.code }}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {theme.name}
                  </Link>
                </TableCell>
                <TableCell>{theme.isLimited ? "Limited" : "Regular"}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {theme.cards} of {group.members.length}
                </TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">
                  {theme.membersWithoutCard.join(", ")}
                </TableCell>
              </TableRow>
            ))}
            {group.themes.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  This group has no themes yet. Make one on the page Themes.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function Songs({ group }: { group: GroupDetails }) {
  const groups = useSuspenseQuery(groupsQuery).data;
  const move = useChange({
    change: (data: { readonly song: number; readonly group: number }) => $moveSong({ data }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Songs</CardTitle>
        <CardDescription>
          Players use the deck of this group for them. A song can move to another group, such as the
          one of its album.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Song</TableHead>
              <TableHead className="w-48">Group</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.songs.map(({ code, name }) => (
              <TableRow key={code}>
                <TableCell className="whitespace-normal">{name}</TableCell>
                <TableCell>
                  <NativeSelect
                    aria-label={`Group of ${name}`}
                    className="w-full"
                    value={group.code}
                    disabled={move.isPending}
                    onChange={(event) =>
                      move.mutate({ song: code, group: Number(event.target.value) })
                    }
                  >
                    {groups.map((other) => (
                      <NativeSelectOption key={other.code} value={other.code}>
                        {other.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </TableCell>
              </TableRow>
            ))}
            {group.songs.length === 0 && (
              <TableRow>
                <TableCell colSpan={2} className="h-24 text-center text-muted-foreground">
                  No song belongs to this group yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
