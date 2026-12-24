import { BeatmapEditor } from "@/components/beatmap-editor";
import { ConfirmButton } from "@/components/confirm-button";
import { Page } from "@/components/page";
import { PictureInput } from "@/components/picture-input";
import { SongFacts, SongFiles } from "@/components/song-fields";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useChange } from "@/hooks/use-change";
import { albumLook, textColourOn } from "@/lib/album-look";
import {
  $changeSong,
  $deleteSong,
  $hideSong,
  $putAlbumLook,
  $putCharts,
  $putRecording,
} from "@/lib/functions/songs";
import { recordingQuery, songQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { SongPage } from "@/lib/server/songLibrary.server";
import { chartsForm, type sortFiles } from "@/lib/song-files";
import type { SongDetails } from "@sslo/content/catalog";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useId, useState } from "react";

export const Route = createFileRoute("/_admin/songs/$code")({
  params: {
    parse: ({ code }) => {
      if (!/^\d{1,5}$/.test(code)) throw notFound();
      return { code: Number(code) };
    },
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context, params }) => context.queryClient.query(songQuery(params.code)),
  component: SongDetailsPage,
});

function SongDetailsPage() {
  const { code } = Route.useParams();
  const song = useSuspenseQuery(songQuery(code)).data;
  const navigate = Route.useNavigate();
  const hide = useChange({
    change: (isHidden: boolean) => $hideSong({ data: { code, isHidden } }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteSong({ data: { code } }),
    onSuccess: (result) => {
      if (report(result, "Deleted.")) void navigate({ to: "/songs" });
    },
  });

  return (
    <Page
      title={song.name}
      description={
        song.isLive
          ? "Players have this song, so it can be hidden but not deleted."
          : "This song comes with the next publication."
      }
      actions={
        song.isLive ? (
          <Button
            variant="outline"
            disabled={hide.isPending}
            onClick={() => hide.mutate(!song.isHidden)}
          >
            {song.isHidden ? "Show in the game" : "Hide in the game"}
          </Button>
        ) : (
          <ConfirmButton
            label="Delete"
            title={`Delete ${song.name}?`}
            description="Its audio and beatmaps go with it. Players never had this song."
            isPending={remove.isPending}
            onConfirm={() => remove.mutate(undefined)}
          />
        )
      }
    >
      {song.details !== null && <Beatmaps song={song} details={song.details} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Facts key={song.name} song={song} />
        <div className="flex flex-col gap-4">
          <Album key={song.group.look?.colour} group={song.group} />
          <Recording song={song} />
        </div>
      </div>
    </Page>
  );
}

function Beatmaps({ song, details }: { song: SongPage; details: SongDetails }) {
  const recording = useQuery(recordingQuery(details));
  const save = useChange({
    change: (data: FormData) => $putCharts({ data }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const { audio, charts } = recording.data ?? {};

  return (
    <Card>
      <CardHeader>
        <CardTitle>Beatmaps</CardTitle>
      </CardHeader>
      <CardContent>
        {audio !== undefined && charts !== undefined ? (
          <BeatmapEditor
            // Other files are another beatmap, with a history of its own
            key={`${details.easy}${details.normal}${details.hard}`}
            song={audio}
            charts={charts}
            isSaving={save.isPending}
            onSave={(changed) => save.mutate(chartsForm(song.code, changed))}
          />
        ) : (
          <p className="text-muted-foreground">
            {recording.isPending
              ? "Loading the song"
              : recording.isError
                ? "The files of this song could not be loaded."
                : "The editor cannot open these beatmaps, because the song changes its tempo or a level has the wrong lanes. You can replace the files below."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Facts({ song }: { song: SongPage }) {
  const save = useChange({
    change: (data: FormData) => $changeSong({ data }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Facts</CardTitle>
        <CardDescription>
          Its group is{" "}
          <Link
            to="/groups/$code"
            params={{ code: song.group.code }}
            className="underline underline-offset-4"
          >
            {song.group.name}
          </Link>
          . Songs move to another group on the page of their group.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          form.set("code", `${song.code}`);
          save.mutate(form);
        }}
      >
        <CardContent>
          <FieldGroup>
            <SongFacts name={song.name} details={song.details ?? undefined} />
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending}>
            Save
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function Album({ group }: { group: SongPage["group"] }) {
  const upload = useChange({
    change: async (file: File) => {
      const form = new FormData();
      form.set("group", `${group.code}`);
      for (const [name, value] of Object.entries(await albumLook(file))) form.set(name, value);
      return $putAlbumLook({ data: form });
    },
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const { look } = group;
  const id = useId();
  const [colour, setColour] = useState(look?.colour ?? "#000000");
  const paint = useChange({
    change: () => {
      const form = new FormData();
      form.set("group", `${group.code}`);
      form.set("colour", colour);
      form.set("textColour", textColourOn(colour));
      return $putAlbumLook({ data: form });
    },
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>In the list of songs</CardTitle>
        <CardDescription>
          All songs of {group.name} share the picture and the colour. A new picture suggests its
          strongest colour. The original game often used the colour of the artist.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          className="flex items-center gap-3 rounded-md border p-2"
          style={look ? { backgroundColor: colour, color: textColourOn(colour) } : undefined}
        >
          <PictureInput
            label={`Album picture of ${group.name}`}
            picture={look?.picture ?? null}
            isPending={upload.isPending}
            className="size-20 shrink-0"
            onPick={(file) => upload.mutate(file)}
          />
          <span className="font-medium">
            {look === null ? "The song waits until there is a picture." : group.name}
          </span>
        </div>
      </CardContent>
      {look !== null && (
        <CardFooter className="gap-2">
          <label htmlFor={`${id}-colour`}>Colour</label>
          <Input
            id={`${id}-colour`}
            type="color"
            className="w-14 p-1"
            value={colour}
            onChange={(event) => setColour(event.target.value)}
          />
          <Button
            variant="outline"
            disabled={colour === look.colour || paint.isPending}
            onClick={() => paint.mutate(undefined)}
          >
            Use this colour
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

function Recording({ song }: { song: SongPage }) {
  const [files, setFiles] = useState<ReturnType<typeof sortFiles>>();
  const replace = useChange({
    change: (data: FormData) => $putRecording({ data }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Replace the audio and beatmaps</CardTitle>
        <CardDescription>
          {song.isOurs
            ? "Changes you made in the editor are lost."
            : "The files of the original game stay, so earlier publications still work."}
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData();
          form.set("code", `${song.code}`);
          for (const [kind, file] of files?.found ?? []) form.set(kind, file);
          replace.mutate(form);
        }}
      >
        <CardContent>
          <SongFiles files={files} onPick={setFiles} />
        </CardContent>
        <CardFooter>
          <Button
            type="submit"
            variant="outline"
            disabled={files?.missing.length !== 0 || replace.isPending}
          >
            Replace
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
