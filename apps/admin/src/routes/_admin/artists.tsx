import { Page } from "@/components/page";
import { PictureInput } from "@/components/picture-input";
import { Button } from "@/components/ui/button";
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
import { $changeArtist, $createArtist, $deleteArtist } from "@/lib/functions/groups";
import {
  letteringPicture,
  placeholderPictures,
  portraitPicture,
  soloLetteringPictures,
} from "@/lib/pictures";
import { artistsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { ArtistDetails } from "@/lib/server/groupLibrary.server";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";

export const Route = createFileRoute("/_admin/artists")({
  loader: ({ context }) => context.queryClient.query(artistsQuery),
  component: Artists,
});

function Artists() {
  const artists = useSuspenseQuery(artistsQuery).data;
  const [dialog, setDialog] = useState<{ readonly artist?: ArtistDetails }>();

  return (
    <Page
      title="Artists"
      description="People who can be members of groups. The game shows their dates on the profile page."
      actions={
        <Button onClick={() => setDialog({})}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New artist
        </Button>
      }
    >
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Artist</TableHead>
              <TableHead>Birthday</TableHead>
              <TableHead className="max-sm:hidden">Debut</TableHead>
              <TableHead className="max-sm:hidden">Groups</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {artists.map((artist) => (
              <TableRow key={artist.code}>
                <TableCell>
                  <div className="flex items-center gap-2 font-medium">
                    <img
                      src={artist.portrait}
                      alt=""
                      loading="lazy"
                      className="size-9 rounded-full bg-muted object-cover"
                    />
                    {artist.name}
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{artist.birthday}</TableCell>
                <TableCell className="tabular-nums max-sm:hidden">{artist.debutedOn}</TableCell>
                <TableCell className="whitespace-normal text-muted-foreground max-sm:hidden">
                  {artist.groups.join(", ")}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Change ${artist.name}`}
                    onClick={() => setDialog({ artist })}
                  >
                    Change
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {dialog && <ArtistDialog artist={dialog.artist} onClose={() => setDialog(undefined)} />}
    </Page>
  );
}

/** A photo that was chosen but not uploaded yet, with an address to show it from. */
type Chosen = { readonly file: File; readonly preview: string };

const choose = (file: File): Chosen => ({ file, preview: URL.createObjectURL(file) });

function ArtistDialog({ artist, onClose }: { artist?: ArtistDetails; onClose: () => void }) {
  const id = useId();
  const [name, setName] = useState(artist?.name ?? "");
  const [photo, setPhoto] = useState<Chosen>();
  const [headshot, setHeadshot] = useState<Chosen>();
  const finish = (success: string) => (result: Parameters<typeof report>[0]) => {
    if (report(result, success)) onClose();
  };
  const save = useChange({
    change: async (form: FormData) => {
      form.set("lettering", await letteringPicture(name.trim()));
      // The headshot can also be cut out of the photo
      const face = headshot ?? photo;
      if (face !== undefined) form.set("portrait", await portraitPicture(face.file));
      if (photo !== undefined) {
        const { small, large } = await placeholderPictures(photo.file, name.trim());
        form.set("smallPlaceholder", small);
        form.set("largePlaceholder", large);
      }
      if (artist === undefined) return $createArtist({ data: form });
      form.set("code", `${artist.code}`);
      for (const [field, picture] of Object.entries(await soloLetteringPictures(name.trim())))
        form.set(field, picture);
      return $changeArtist({ data: form });
    },
    onSuccess: finish("Saved to the draft."),
  });
  const remove = useChange({
    change: (code: number) => $deleteArtist({ data: { code } }),
    onSuccess: finish("Deleted."),
  });
  const fields = [
    { field: "birthday", label: "Birthday", type: "date", value: artist?.birthday },
    { field: "debutedOn", label: "Debut", type: "date", value: artist?.debutedOn },
    { field: "debutAlbum", label: "Debut album", type: "text", value: artist?.debutAlbum },
  ] as const;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{artist === undefined ? "New artist" : artist.name}</DialogTitle>
          <DialogDescription>
            {artist === undefined
              ? "Add them to a group afterwards."
              : "New pictures count for groups this artist joins from now on. Change the others on the page of the group."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(new FormData(event.currentTarget));
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                name="name"
                required
                maxLength={30}
                pattern="[^<>]*\S[^<>]*"
                title="Without < and >"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {fields.map(({ field, label, type, value }) => (
              <Field key={field}>
                <FieldLabel htmlFor={`${id}-${field}`}>{label}</FieldLabel>
                <Input
                  id={`${id}-${field}`}
                  name={field}
                  type={type}
                  maxLength={60}
                  defaultValue={value ?? ""}
                />
              </Field>
            ))}
            <div className="flex gap-4">
              <Field className="w-auto">
                <FieldLabel>Photo</FieldLabel>
                <PictureInput
                  label="Photo"
                  picture={photo?.preview ?? null}
                  className="aspect-[226/318] h-32 w-auto!"
                  onPick={(file) => setPhoto(choose(file))}
                />
              </Field>
              <Field className="w-auto">
                <FieldLabel>Headshot</FieldLabel>
                <PictureInput
                  label="Headshot"
                  picture={(headshot ?? photo)?.preview ?? artist?.portrait ?? null}
                  className="size-20! rounded-full"
                  onPick={(file) => setHeadshot(choose(file))}
                />
              </Field>
            </div>
            <FieldDescription>
              The photo becomes the grey card for an empty place. Without a headshot, it is cut out
              of the photo.
            </FieldDescription>
          </FieldGroup>
          <DialogFooter>
            {artist?.groups.length === 0 && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={remove.isPending}
                onClick={() => remove.mutate(artist.code)}
              >
                Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={(artist === undefined && photo === undefined) || save.isPending}
            >
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
