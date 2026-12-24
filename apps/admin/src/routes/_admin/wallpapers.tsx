import { Choice } from "@/components/choice";
import { EventPicture } from "@/components/event-form";
import { StoreDialog } from "@/components/store-dialog";
import { ItemNameField, PriceFields, SaleFields } from "@/components/store-fields";
import { StoreList } from "@/components/store-list";
import { useChange } from "@/hooks/use-change";
import { describePrice, describeSale } from "@/lib/describe";
import { type Finished, missing } from "@/lib/finished";
import { $saveWallpaper } from "@/lib/functions/store";
import { addressOf } from "@/lib/picture-address";
import { storeQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { StoreItems, WallpaperDesign } from "@/lib/server/storeLibrary.server";
import { uploadPicture } from "@/lib/uploads";
import type { WallpaperAccess } from "@sslo/content/storeItems";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/wallpapers")({
  loader: ({ context: { queryClient } }) => queryClient.query(storeQuery),
  component: Wallpapers,
});

type Wallpaper = StoreItems["wallpapers"][number];

const describeAccess = (access: WallpaperAccess): string => {
  switch (access.kind) {
    case "free":
      return "Free for everyone";
    case "reward":
      return "Only as a reward";
    case "sale":
      return [describePrice(access.price), describeSale(access)].filter(Boolean).join(", ");
  }
};

function Wallpapers() {
  const { wallpapers } = useSuspenseQuery(storeQuery).data;
  const [open, setOpen] = useState<{ readonly wallpaper?: Wallpaper }>();
  return (
    <StoreList
      title="Wallpapers"
      description="Pictures behind the lobby. Players put on as many as 11, which take turns."
      newLabel="New wallpaper"
      items={wallpapers}
      nameOf={({ name }) => name}
      detailOf={({ groupName }) => groupName}
      columns={[
        {
          title: "Wallpaper",
          cell: ({ picture }) => (
            <img src={picture} alt="" loading="lazy" className="size-12 rounded-md bg-muted" />
          ),
        },
        { title: "How players get it", cell: ({ access }) => describeAccess(access) },
      ]}
      onNew={() => setOpen({})}
      onOpen={(wallpaper) => setOpen({ wallpaper })}
    >
      {open && <WallpaperDialog wallpaper={open.wallpaper} onClose={() => setOpen(undefined)} />}
    </StoreList>
  );
}

const ACCESSES = {
  reward: { kind: "reward" },
  sale: {
    kind: "sale",
    price: { currency: "diamond", amount: 400 },
    startsAt: null,
    endsAt: null,
  },
  free: { kind: "free" },
} as const satisfies Record<WallpaperAccess["kind"], WallpaperAccess>;

type Picture = Pick<WallpaperDesign, "small" | "large">;

const finish = (
  { name, group, access }: Pick<WallpaperDesign, "name" | "group" | "access">,
  picture: Picture | undefined,
): Finished<WallpaperDesign> => {
  if (picture === undefined) return missing("Add a picture.");
  if (access.kind === "sale") {
    const { startsAt, endsAt } = access;
    if (startsAt !== null && endsAt !== null && startsAt >= endsAt)
      return missing("It has to end after it starts.");
  }
  const { small, large } = picture;
  return { kind: "ready", design: { name, group, small, large, access } };
};

function WallpaperDialog({ wallpaper, onClose }: { wallpaper?: Wallpaper; onClose: () => void }) {
  const { groups } = useSuspenseQuery(storeQuery).data;
  const [name, setName] = useState(wallpaper?.name ?? "");
  const [group, setGroup] = useState(wallpaper?.group ?? groups.at(-1)?.code ?? 0);
  const [access, setAccess] = useState<WallpaperAccess>(wallpaper?.access ?? ACCESSES.reward);
  const [picture, setPicture] = useState<Picture | undefined>(wallpaper);
  const upload = useChange({
    change: (file: File) =>
      Promise.all([uploadPicture("smallWallpaper", file), uploadPicture("largeWallpaper", file)]),
    onSuccess: ([small, large]) => {
      if (small === null || large === null) toast.error(REFUSALS.unusable_picture);
      else setPicture({ small, large });
    },
  });

  return (
    <StoreDialog
      item="wallpaper"
      saved={wallpaper}
      title={wallpaper?.name ?? "New wallpaper"}
      description="Nobody sees it until it is published."
      finished={finish({ name, group, access }, picture)}
      save={(design) => $saveWallpaper({ data: { code: wallpaper?.code ?? null, design } })}
      onClose={onClose}
    >
      <ItemNameField value={name} onChange={setName} />
      <Choice
        label="Album"
        value={group}
        choices={groups.map(({ code, name: label }) => ({ value: code, label }))}
        onChange={setGroup}
      >
        The shop lists it there, with the sign of the album.
      </Choice>
      <div className="max-w-60">
        <EventPicture
          label="Picture"
          hint="A square, 1024 × 1024. Phones show the middle of it"
          className="aspect-square"
          picture={picture === undefined ? null : addressOf(picture.large)}
          isPending={upload.isPending}
          onPick={(file) => upload.mutate(file)}
        />
      </div>
      <AccessFields saved={wallpaper} access={access} onChange={setAccess} />
    </StoreDialog>
  );
}

/** How players get a wallpaper, with a price if the shop has it. */
function AccessFields({
  saved,
  access,
  onChange,
}: {
  saved: Wallpaper | undefined;
  access: WallpaperAccess;
  onChange: (access: WallpaperAccess) => void;
}) {
  const free = { value: "free", label: "Free for everyone" } as const;
  if (saved?.status === "live" && saved.access.kind === "free")
    return (
      <Choice label="How players get it" value="free" choices={[free]} onChange={() => {}}>
        Everyone has it already, so it stays free.
      </Choice>
    );
  return (
    <>
      <Choice
        label="How players get it"
        value={access.kind}
        choices={[
          { value: "reward", label: "Only as a reward" },
          { value: "sale", label: "In the shop, and as a reward" },
          free,
        ]}
        onChange={(kind) => onChange(saved?.access.kind === kind ? saved.access : ACCESSES[kind])}
      >
        Rewards are in events, star passes, missions, offers and gifts. Once it is free in the game,
        that cannot be changed.
      </Choice>
      {access.kind === "sale" && (
        <>
          <PriceFields price={access.price} onChange={(price) => onChange({ ...access, price })} />
          <SaleFields
            isOptional
            startsAt={access.startsAt}
            endsAt={access.endsAt}
            onChange={(times) => onChange({ ...access, ...times })}
          />
        </>
      )}
    </>
  );
}
