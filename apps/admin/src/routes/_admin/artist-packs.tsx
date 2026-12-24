import { Choice } from "@/components/choice";
import { NumberField } from "@/components/number-field";
import { StoreDialog } from "@/components/store-dialog";
import { ItemNameField } from "@/components/store-fields";
import { StoreList } from "@/components/store-list";
import { SwitchField } from "@/components/switch-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { UploadedPicture } from "@/components/uploaded-picture";
import { useChange } from "@/hooks/use-change";
import { type Finished, missing } from "@/lib/finished";
import { formatNumber } from "@/lib/format";
import { formOf } from "@/lib/forms";
import { $saveArtistPack, $uploadClip } from "@/lib/functions/store";
import { addressOf } from "@/lib/picture-address";
import { storeQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { ArtistPackDesign, StoreItems } from "@/lib/server/storeLibrary.server";
import {
  type Handwriting,
  HANDWRITING_BUTTONS,
  NO_CLIPS,
  type Voice,
  VOICE_CLIPS,
  VOICE_PLACES,
  type VoiceClip,
} from "@sslo/content/storeItems";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/artist-packs")({
  loader: ({ context: { queryClient } }) => queryClient.query(storeQuery),
  component: ArtistPacks,
});

type ArtistPack = StoreItems["artistPacks"][number];

const describeContents = ({ handwriting, voice }: ArtistPack): string =>
  handwriting.isUsed ? `Handwriting${voice.isUsed ? " and voice" : ""}` : "Voice";

function ArtistPacks() {
  const { artistPacks } = useSuspenseQuery(storeQuery).data;
  const [open, setOpen] = useState<{ readonly pack?: ArtistPack }>();
  return (
    <StoreList
      title="Artist packs"
      description="The voice and the handwriting of an artist, which players can switch on. Only use what the artist really said and wrote."
      newLabel="New artist pack"
      items={artistPacks}
      nameOf={({ name }) => name}
      detailOf={({ artistName }) => artistName}
      columns={[
        {
          title: "Pack",
          cell: ({ picture }) => (
            <img
              src={addressOf(picture)}
              alt=""
              loading="lazy"
              className="size-12 rounded-md bg-muted"
            />
          ),
        },
        { title: "Contents", cell: describeContents },
        {
          title: "Price",
          cell: ({ price, isOnSale }) =>
            isOnSale ? `${formatNumber(price)} diamonds` : "Not on sale",
        },
      ]}
      onNew={() => setOpen({})}
      onOpen={(pack) => setOpen({ pack })}
    >
      {open && <ArtistPackDialog pack={open.pack} onClose={() => setOpen(undefined)} />}
    </StoreList>
  );
}

const BUTTON_NAMES = { ready: "Ready", start: "Start", selectMusic: "Music select" };

/** What the window changes. The pictures of a new pack are still missing. */
type Draft = Omit<ArtistPackDesign, "picture" | "detailPicture" | "handwriting"> & {
  readonly picture: string | null;
  readonly detailPicture: string | null;
  readonly hasHandwriting: boolean;
  readonly buttons: Readonly<Record<(typeof HANDWRITING_BUTTONS)[number], string | null>>;
};

const draftOf = (pack: ArtistPack | undefined, artist: number): Draft => {
  if (pack === undefined)
    return {
      name: "",
      artist,
      price: 500,
      isOnSale: true,
      picture: null,
      detailPicture: null,
      hasHandwriting: true,
      buttons: { ready: null, start: null, selectMusic: null },
      voice: { isUsed: false, clips: NO_CLIPS },
    };
  const { name, price, isOnSale, picture, detailPicture, voice } = pack;
  const { isUsed: hasHandwriting, ...buttons } = pack.handwriting;
  const shop = { price, isOnSale, picture, detailPicture };
  return { name, artist: pack.artist, ...shop, hasHandwriting, buttons, voice };
};

/** Pictures of buttons can only be missing while the pack does not use them. */
const handwritingOf = ({ hasHandwriting, buttons }: Draft): Handwriting | undefined => {
  const { ready, start, selectMusic } = buttons;
  if (!hasHandwriting) return { isUsed: false, ...buttons };
  if (ready === null || start === null || selectMusic === null) return undefined;
  return { isUsed: true, ready, start, selectMusic };
};

/** The finished pack, or what it still needs. */
const finish = (draft: Draft): Finished<ArtistPackDesign> => {
  const { hasHandwriting: _, buttons: __, picture, detailPicture, ...rest } = draft;
  const handwriting = handwritingOf(draft);
  if (picture === null || detailPicture === null) return missing("Add both pictures for the shop.");
  if (handwriting === undefined) return missing("Add handwriting for all three buttons.");
  if (rest.voice.isUsed && VOICE_CLIPS.every((clip) => rest.voice.clips[clip] === null))
    return missing("Add at least one clip.");
  if (!handwriting.isUsed && !rest.voice.isUsed)
    return missing("A pack needs a voice or handwriting.");
  return { kind: "ready", design: { ...rest, picture, detailPicture, handwriting } };
};

function ArtistPackDialog({ pack, onClose }: { pack?: ArtistPack; onClose: () => void }) {
  const { artists } = useSuspenseQuery(storeQuery).data;
  const [draft, setDraft] = useState(() => draftOf(pack, artists[0]?.code ?? 0));
  const change = (changed: Partial<Draft>) => setDraft((current) => ({ ...current, ...changed }));

  return (
    <StoreDialog
      item="artist_pack"
      saved={pack}
      title={pack?.name ?? "New artist pack"}
      description="Players keep a pack when it is not on sale any more. The others see it with a lock."
      finished={finish(draft)}
      save={(design) => $saveArtistPack({ data: { code: pack?.code ?? null, design } })}
      onClose={onClose}
    >
      <ItemNameField value={draft.name} onChange={(name) => change({ name })} />
      <Choice
        label="Artist"
        value={draft.artist}
        choices={artists.map(({ code, name }) => ({ value: code, label: name }))}
        onChange={(artist) => change({ artist })}
      />
      <NumberField
        label="Price"
        unit="diamonds"
        min={1}
        max={100_000}
        value={draft.price}
        onChange={(price) => change({ price })}
      />
      <SwitchField
        label="On sale"
        isOn={draft.isOnSale}
        onChange={(isOnSale) => change({ isOnSale })}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <UploadedPicture
          label="In the list"
          hint="236 × 236"
          className="aspect-square"
          kind="artistPack"
          path={draft.picture}
          onUpload={(picture) => change({ picture })}
        />
        <UploadedPicture
          label="In the window about it"
          hint="474 × 424"
          className="aspect-[474/424]"
          kind="artistPackDetails"
          path={draft.detailPicture}
          onUpload={(detailPicture) => change({ detailPicture })}
        />
      </div>
      <FieldSet>
        <FieldLegend>Handwriting</FieldLegend>
        <SwitchField
          label="Change the buttons"
          isOn={draft.hasHandwriting}
          onChange={(hasHandwriting) => change({ hasHandwriting })}
        />
        {draft.hasHandwriting && (
          <div className="grid items-start gap-4 sm:grid-cols-3">
            {HANDWRITING_BUTTONS.map((button) => (
              <UploadedPicture
                key={button}
                label={BUTTON_NAMES[button]}
                hint="Dark letters on transparent, 330 × 72"
                className="aspect-[330/72] bg-neutral-200"
                kind="handwriting"
                path={draft.buttons[button]}
                onUpload={(path) =>
                  setDraft((current) => ({
                    ...current,
                    buttons: { ...current.buttons, [button]: path },
                  }))
                }
              />
            ))}
          </div>
        )}
      </FieldSet>
      <VoiceFields
        voice={draft.voice}
        onChange={(update) => setDraft((current) => ({ ...current, voice: update(current.voice) }))}
      />
    </StoreDialog>
  );
}

/** Clips are found by the names of their files, such as powerUp.ogg. */
const clipOf = (file: File): VoiceClip | undefined =>
  VOICE_CLIPS.find((clip) => `${clip}.ogg`.toLowerCase() === file.name.toLowerCase());

const placeOf = (clip: VoiceClip): string =>
  clip === "preview" ? "“Listen” in the shop" : VOICE_PLACES[clip].english;

function VoiceFields({
  voice,
  onChange,
}: {
  voice: Voice;
  onChange: (update: (voice: Voice) => Voice) => void;
}) {
  const id = useId();
  const put = (clips: Partial<Voice["clips"]>) =>
    onChange((current) => ({ ...current, clips: { ...current.clips, ...clips } }));
  const upload = useChange({
    change: async (files: ReadonlyArray<File>) => {
      const uploaded = new Map<VoiceClip, string>();
      for (const file of files) {
        const clip = clipOf(file);
        const path = clip && (await $uploadClip({ data: formOf({ file }) }));
        if (clip === undefined) toast.error(`No clip is called ${file.name}.`);
        else if (path) uploaded.set(clip, path);
        else toast.error(`${file.name}: ${REFUSALS.unusable_clip}`);
      }
      return uploaded;
    },
    onSuccess: (uploaded) => put(Object.fromEntries(uploaded)),
  });

  return (
    <FieldSet>
      <FieldLegend>Voice</FieldLegend>
      <SwitchField
        label="Play clips"
        isOn={voice.isUsed}
        onChange={(isUsed) => onChange((current) => ({ ...current, isUsed }))}
      />
      {voice.isUsed && (
        <>
          <Field>
            <FieldLabel htmlFor={id}>Add clips</FieldLabel>
            <Input
              id={id}
              type="file"
              multiple
              accept=".ogg"
              disabled={upload.isPending}
              onChange={(event) => upload.mutate([...(event.target.files ?? [])])}
            />
            <FieldDescription>
              Each file has the name of its clip, such as ready.ogg. They are Ogg Vorbis in stereo
              with 44.1 kHz, and 15 seconds at most. The game is silent where there is none.
            </FieldDescription>
          </Field>
          <ul className="flex flex-col gap-2">
            {VOICE_CLIPS.map((clip) => (
              <Clip
                key={clip}
                clip={clip}
                path={voice.clips[clip]}
                onRemove={() => put({ [clip]: null })}
              />
            ))}
          </ul>
        </>
      )}
    </FieldSet>
  );
}

function Clip({
  clip,
  path,
  onRemove,
}: {
  clip: VoiceClip;
  path: string | null;
  onRemove: () => void;
}) {
  return (
    <li className="flex min-h-8 flex-wrap items-center gap-2">
      <span className="w-56">
        <span className="font-medium">{clip}</span>{" "}
        <span className="text-muted-foreground">{placeOf(clip)}</span>
      </span>
      {path === null ? (
        <span className="text-muted-foreground">None</span>
      ) : (
        <>
          <audio
            controls
            preload="none"
            src={encodeURI(`/recordings${path}`)}
            className="h-8 w-52"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Remove the clip ${clip}`}
            onClick={onRemove}
          >
            Remove
          </Button>
        </>
      )}
    </li>
  );
}
