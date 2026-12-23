import { Page } from "@/components/page";
import { PictureInput } from "@/components/picture-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useChange } from "@/hooks/use-change";
import { type Border, edgePictures, edgeTemplate, loadLetters, ownEdgePictures } from "@/lib/edges";
import { $createEdges, $deleteEdges, $putEdge } from "@/lib/functions/edges";
import { withPicture } from "@/lib/pictures";
import { edgesQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { EdgesDetails } from "@/lib/server/edgeLibrary.server";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GRADE_LETTERS, type GradeLetter } from "@sslo/content/catalog";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useEffect, useId, useState } from "react";

export const Route = createFileRoute("/_admin/edges")({
  loader: ({ context }) => context.queryClient.query(edgesQuery),
  component: Edges,
});

function Edges() {
  const edges = useSuspenseQuery(edgesQuery).data;
  const [isMaking, setIsMaking] = useState(false);

  return (
    <Page
      title="Card edges"
      description="The borders around the cards of a theme, with one for each grade."
      actions={
        <Button onClick={() => setIsMaking(true)}>
          <HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
          New card edges
        </Button>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        {edges.map((edge) => (
          <EdgesCard key={edge.code} edges={edge} />
        ))}
      </div>
      {isMaking && <NewEdges onClose={() => setIsMaking(false)} />}
    </Page>
  );
}

/** Behind the empty middle of an edge, where the photo is in the game. */
const PHOTO = "bg-linear-to-b from-neutral-400 to-neutral-600";

function EdgesCard({ edges: { code, name, pictures, themes, isLive } }: { edges: EdgesDetails }) {
  const upload = useChange({
    change: ({ grade, file }: { grade: GradeLetter; file: File }) =>
      withPicture(file, async (picture) => {
        const data = new FormData();
        data.set("code", `${code}`);
        data.set("grade", grade);
        for (const [size, drawn] of Object.entries(await ownEdgePictures(picture)))
          data.set(size, drawn);
        return $putEdge({ data });
      }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteEdges({ data: { code } }),
    onSuccess: (result) => report(result, "Deleted."),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{name}</CardTitle>
        <CardDescription className="line-clamp-2">
          {themes.length === 0
            ? "No theme uses them yet."
            : themes.map((theme, index) => (
                <Fragment key={theme.code}>
                  {index > 0 && ", "}
                  <Link
                    to="/themes/$code"
                    params={{ code: theme.code }}
                    className="underline-offset-4 hover:underline"
                  >
                    {theme.name}
                  </Link>
                </Fragment>
              ))}
        </CardDescription>
        <CardAction>
          {!isLive && themes.length > 0 && <Badge variant="outline">Not in the game yet</Badge>}
          {!isLive && themes.length === 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={remove.isPending}
              onClick={() => remove.mutate(undefined)}
            >
              Delete
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="grid grid-cols-5 gap-1">
        {pictures.map(({ grade, picture }) => (
          <PictureInput
            key={grade}
            label={`${name}, grade ${grade}`}
            picture={picture}
            isPending={upload.isPending && upload.variables.grade === grade}
            className={`aspect-[3/4] ${PHOTO}`}
            onPick={(file) => upload.mutate({ grade, file })}
          />
        ))}
      </CardContent>
    </Card>
  );
}

const downloadTemplate = async () => {
  const address = URL.createObjectURL(await edgeTemplate());
  const link = document.createElement("a");
  link.href = address;
  link.download = "card-edges-template.png";
  link.click();
  URL.revokeObjectURL(address);
};

type Drawn = {
  readonly pictures: ReadonlyMap<GradeLetter, Awaited<ReturnType<typeof edgePictures>>>;
  /** Addresses to show them from before they are uploaded. */
  readonly previews: ReadonlyArray<string>;
};

function NewEdges({ onClose }: { onClose: () => void }) {
  const id = useId();
  const edges = useSuspenseQuery(edgesQuery).data;
  const letters = useQuery({
    queryKey: ["edge-letters", edges],
    queryFn: () => loadLetters(edges),
    staleTime: Number.POSITIVE_INFINITY,
  }).data;
  const [name, setName] = useState("");
  const [colours, setColours] = useState({ from: "#f7a8c4", to: "#8f7bea" });
  const [file, setFile] = useState<File>();
  const [drawn, setDrawn] = useState<Drawn>();

  useEffect(() => {
    if (letters === undefined) return;
    let isCurrent = true;
    const drawAll = async (border: Border) =>
      new Map(
        await Promise.all(
          GRADE_LETTERS.map(
            async (grade) => [grade, await edgePictures(border, grade, letters)] as const,
          ),
        ),
      );
    let previews: ReadonlyArray<string> = [];
    void (file === undefined ? drawAll(colours) : withPicture(file, drawAll)).then((pictures) => {
      if (!isCurrent) return;
      previews = Array.from(pictures.values(), ({ Large }) => URL.createObjectURL(Large));
      setDrawn({ pictures, previews });
    });
    return () => {
      isCurrent = false;
      for (const address of previews) URL.revokeObjectURL(address);
    };
  }, [letters, colours, file]);

  const create = useChange({
    change: (pictures: Drawn["pictures"]) => {
      const data = new FormData();
      data.set("name", name);
      for (const [grade, sizes] of pictures)
        for (const [size, picture] of Object.entries(sizes)) data.set(`${grade}[${size}]`, picture);
      return $createEdges({ data });
    },
    onSuccess: (result) => {
      if (report(result, "Made. Pick them on the page of a theme.")) onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New card edges</DialogTitle>
          <DialogDescription>
            You only need a border. The letters, the stars and the dark parts behind the names are
            added for every grade.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (drawn !== undefined) create.mutate(drawn.pictures);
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
            <div className="grid grid-cols-2 gap-4">
              {(["from", "to"] as const).map((end) => (
                <Field key={end}>
                  <FieldLabel htmlFor={`${id}-${end}`}>
                    {end === "from" ? "Colour at the top left" : "Colour at the bottom right"}
                  </FieldLabel>
                  <Input
                    id={`${id}-${end}`}
                    type="color"
                    className="px-1"
                    disabled={file !== undefined}
                    value={colours[end]}
                    onChange={(event) => setColours({ ...colours, [end]: event.target.value })}
                  />
                </Field>
              ))}
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-border`}>Or a picture of a border</FieldLabel>
              <Input
                id={`${id}-border`}
                type="file"
                accept="image/png,image/webp"
                onChange={(event) => setFile(event.target.files?.[0])}
              />
              <FieldDescription>
                With a transparent middle, at least 270 × 360. The{" "}
                <button
                  type="button"
                  className="underline underline-offset-4"
                  onClick={() => void downloadTemplate()}
                >
                  template
                </button>{" "}
                shows where the card is.
              </FieldDescription>
            </Field>
            <div className="grid min-h-24 grid-cols-5 gap-1">
              {drawn?.previews.map((address, index) => (
                <img
                  key={address}
                  src={address}
                  alt={`Preview of grade ${GRADE_LETTERS[index]}`}
                  className={`rounded-md ${PHOTO}`}
                />
              ))}
            </div>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={drawn === undefined || create.isPending}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
