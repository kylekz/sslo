import { Choice } from "@/components/choice";
import { StoreDialog } from "@/components/store-dialog";
import { PriceFields, SaleFields } from "@/components/store-fields";
import { StoreList } from "@/components/store-list";
import { TextFields } from "@/components/text-fields";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { UploadedPicture } from "@/components/uploaded-picture";
import { useChange } from "@/hooks/use-change";
import { describePrice, describeTimes } from "@/lib/describe";
import { type Finished, missing } from "@/lib/finished";
import { formatNumber } from "@/lib/format";
import { $saveBundle } from "@/lib/functions/store";
import { addressOf } from "@/lib/picture-address";
import { bundlePicture } from "@/lib/pictures";
import { contentQuery, storeQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { BundleDesign, StoreItems } from "@/lib/server/storeLibrary.server";
import { uploadPicture } from "@/lib/uploads";
import { addDays, dayAt } from "@sslo/content/koreanDays";
import {
  type Bundle,
  DUPLICATE_DIAMONDS,
  MOST_IN_BUNDLE,
  type Price,
} from "@sslo/content/storeItems";
import type { EventText } from "@sslo/content/texts";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/offers")({
  loader: ({ context: { queryClient } }) => queryClient.query(storeQuery),
  component: Offers,
});

type Offer = StoreItems["bundles"][number];
type Contents = Bundle["contents"];
type Content = Contents[number];

const keyOf = ({ kind, code }: Content): string => `${kind} ${code}`;

function Offers() {
  const { bundles } = useSuspenseQuery(storeQuery).data;
  const [open, setOpen] = useState<{ readonly offer?: Offer }>();
  return (
    <StoreList
      title="Offers"
      description="Wallpapers and sets of profile pictures that are in the shop for some time. Each player can buy an offer once."
      newLabel="New offer"
      items={bundles}
      nameOf={({ name }) => name.english}
      detailOf={describeTimes}
      columns={[
        {
          title: "Offer",
          cell: ({ picture }) => (
            <img src={addressOf(picture)} alt="" loading="lazy" className="h-12 rounded-md" />
          ),
        },
        { title: "Price", cell: ({ price }) => describePrice(price) },
      ]}
      onNew={() => setOpen({})}
      onOpen={(offer) => setOpen({ offer })}
    >
      {open && <OfferDialog offer={open.offer} onClose={() => setOpen(undefined)} />}
    </StoreList>
  );
}

const NOTHING: EventText = { english: "", korean: null };

/** What the window changes. The picture of a new offer is still missing, and its times can be empty. */
type Draft = Omit<BundleDesign, "picture" | "startsAt" | "endsAt"> & {
  readonly picture: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
};

/** A new offer is on for two weeks, like most of the original game. */
const newOffer = (now: number): Draft => {
  const tomorrow = addDays(dayAt(now), 1);
  return {
    name: NOTHING,
    text: NOTHING,
    picture: null,
    price: { currency: "diamond", amount: 500 },
    contents: [],
    startsAt: `${tomorrow}T00:00`,
    endsAt: `${addDays(tomorrow, 14)}T00:00`,
  };
};

/** The finished offer, or what it still needs. */
const finish = (draft: Draft): Finished<BundleDesign> => {
  const { contents, picture, startsAt, endsAt } = draft;
  if (contents.length === 0) return missing("Add something to it.");
  if (new Set(contents.map(keyOf)).size < contents.length)
    return missing("The same thing is in it twice.");
  if (startsAt === null || endsAt === null || startsAt >= endsAt)
    return missing("It has to end after it starts.");
  if (picture === null) return missing("Add a picture, or let the panel draw one.");
  return { kind: "ready", design: { ...draft, picture, startsAt, endsAt } };
};

function OfferDialog({ offer, onClose }: { offer?: Offer; onClose: () => void }) {
  const { now } = useSuspenseQuery(contentQuery).data;
  const [draft, setDraft] = useState<Draft>(() => {
    if (offer === undefined) return newOffer(now);
    const { code: _, status: __, ...design } = offer;
    return design;
  });
  const change = (changed: Partial<Draft>) => setDraft((current) => ({ ...current, ...changed }));

  return (
    <StoreDialog
      item="bundle"
      saved={offer}
      title={offer?.name.english ?? "New offer"}
      description="Players see it after the next publication, once it starts."
      finished={finish(draft)}
      save={(design) => $saveBundle({ data: { code: offer?.code ?? null, design } })}
      onClose={onClose}
    >
      <TextFields
        label="Name"
        maxLength={60}
        text={draft.name}
        onChange={(name) => change({ name })}
      />
      <TextFields
        label="Text"
        maxLength={300}
        isLong
        text={draft.text}
        onChange={(text) => change({ text })}
      >
        The window about the offer also lists what is in it.
      </TextFields>
      <ContentFields contents={draft.contents} onChange={(contents) => change({ contents })} />
      <PriceFields price={draft.price} onChange={(price) => change({ price })} />
      <Compensation price={draft.price} contents={draft.contents} />
      <SaleFields startsAt={draft.startsAt} endsAt={draft.endsAt} onChange={change} />
      <OfferPicture
        contents={draft.contents}
        picture={draft.picture}
        onChange={(picture) => change({ picture })}
      />
    </StoreDialog>
  );
}

/** Things that can be in an offer. Everyone has the free wallpapers already. */
const useSections = () => {
  const { wallpapers, profileSets } = useSuspenseQuery(storeQuery).data;
  const optionOf = (kind: Content["kind"]) => (item: { code: number; name: string }) => {
    const content = { kind, code: item.code } satisfies Content;
    return { content, value: keyOf(content), label: item.name };
  };
  return [
    {
      label: "Wallpapers",
      choices: wallpapers
        .filter(({ access }) => access.kind !== "free")
        .map(optionOf("background")),
    },
    { label: "Profile pictures", choices: profileSets.map(optionOf("profile_set")) },
  ];
};

function ContentFields({
  contents,
  onChange,
}: {
  contents: Contents;
  onChange: (contents: Contents) => void;
}) {
  const sections = useSections();
  const all = sections.flatMap(({ choices }) => choices);
  const used = new Set(contents.map(keyOf));
  const next = all.find(({ value }) => !used.has(value));

  return (
    <FieldSet>
      <FieldLegend>What is in it</FieldLegend>
      {contents.map((content, index) => (
        <div key={index} className="flex items-end gap-2">
          <Choice
            label={`Thing ${index + 1}`}
            value={keyOf(content)}
            choices={[]}
            sections={sections}
            onChange={(key) => {
              const chosen = all.find(({ value }) => value === key);
              if (chosen !== undefined) onChange(contents.with(index, chosen.content));
            }}
          />
          <Button
            type="button"
            variant="outline"
            aria-label={`Remove thing ${index + 1}`}
            onClick={() => onChange(contents.toSpliced(index, 1))}
          >
            Remove
          </Button>
        </div>
      ))}
      {contents.length < MOST_IN_BUNDLE && next !== undefined && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => onChange([...contents, next.content])}
        >
          Add something
        </Button>
      )}
    </FieldSet>
  );
}

/** What players get back for things they have already, and whether that is more than they pay. */
function Compensation({ price, contents }: { price: Price; contents: Contents }) {
  const { profileSets } = useSuspenseQuery(storeQuery).data;
  const diamonds = contents.reduce((sum, { kind, code }) => {
    if (kind === "background") return sum + DUPLICATE_DIAMONDS.background;
    const pictures = profileSets.find((set) => set.code === code)?.pictures ?? [];
    return sum + pictures.length * DUPLICATE_DIAMONDS.profilePicture;
  }, 0);
  return (
    <>
      <FieldDescription>
        The game says before the purchase what a player has already, and gives{" "}
        {formatNumber(diamonds)} diamonds to somebody who has all of it.
        {price.currency === "rhythm_point" &&
          " It can only say so to players with at least as many diamonds as the price is rhythm points. The others read about it in the text."}
      </FieldDescription>
      {price.currency === "diamond" && price.amount < diamonds && (
        <FieldError>
          That is more than it costs, so somebody could buy it for the difference.
        </FieldError>
      )}
    </>
  );
}

function OfferPicture({
  contents,
  picture,
  onChange,
}: {
  contents: Contents;
  picture: string | null;
  onChange: (picture: string) => void;
}) {
  const { wallpapers, profileSets } = useSuspenseQuery(storeQuery).data;
  const draw = useChange({
    change: async () => {
      const codesOf = (wanted: Content["kind"]) =>
        contents.flatMap(({ kind, code }) => (kind === wanted ? [code] : []));
      const [first] = codesOf("background");
      const faces = codesOf("profile_set").flatMap(
        (code) => profileSets.find((set) => set.code === code)?.pictures ?? [],
      );
      const drawn = await bundlePicture(
        wallpapers.find(({ code }) => code === first)?.picture,
        faces.map((face) => addressOf(face.picture)),
      );
      return uploadPicture("shopPack", drawn);
    },
    onSuccess: (path) => {
      if (path === null) toast.error(REFUSALS.unusable_picture);
      else onChange(path);
    },
  });
  return (
    <div className="flex max-w-60 flex-col gap-2">
      <UploadedPicture
        label="Picture"
        hint="In the shop, 230 × 200"
        className="aspect-[230/200]"
        kind="shopPack"
        path={picture}
        onUpload={onChange}
      />
      <Button
        type="button"
        variant="outline"
        disabled={draw.isPending || contents.length === 0}
        onClick={() => draw.mutate()}
      >
        Draw it from what is in it
      </Button>
    </div>
  );
}
