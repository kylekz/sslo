import { Choice } from "@/components/choice";
import { PictureInput } from "@/components/picture-input";
import { StoreDialog } from "@/components/store-dialog";
import { ItemNameField } from "@/components/store-fields";
import { StoreList } from "@/components/store-list";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { useChange } from "@/hooks/use-change";
import { missing } from "@/lib/finished";
import { plural } from "@/lib/format";
import { $saveProfileSet } from "@/lib/functions/store";
import { addressOf } from "@/lib/picture-address";
import { storeQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { StoreItems } from "@/lib/server/storeLibrary.server";
import { uploadPicture } from "@/lib/uploads";
import { DUPLICATE_DIAMONDS } from "@sslo/content/storeItems";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/profiles")({
  loader: ({ context: { queryClient } }) => queryClient.query(storeQuery),
  component: ProfileSets,
});

type ProfileSet = StoreItems["profileSets"][number];

const MOST_FACES = 3;

function ProfileSets() {
  const { profileSets } = useSuspenseQuery(storeQuery).data;
  const [open, setOpen] = useState<{ readonly set?: ProfileSet }>();
  return (
    <StoreList
      title="Profile pictures"
      description="Players get all pictures of a set together, as a reward or in an offer. The first one of each album is free, and not in this list."
      newLabel="New set"
      items={profileSets}
      nameOf={({ name }) => name}
      detailOf={({ groupName }) => groupName}
      columns={[
        {
          title: "Set",
          cell: ({ pictures }) => (
            <div className="flex -space-x-3">
              {pictures.slice(0, MOST_FACES).map(({ code, picture }) => (
                <img
                  key={code}
                  src={addressOf(picture)}
                  alt=""
                  loading="lazy"
                  className="size-9 rounded-full bg-muted object-cover"
                />
              ))}
            </div>
          ),
        },
        { title: "Pictures", cell: ({ pictures }) => plural(pictures.length, "picture") },
      ]}
      onNew={() => setOpen({})}
      onOpen={(set) => setOpen({ set })}
    >
      {open && <ProfileSetDialog set={open.set} onClose={() => setOpen(undefined)} />}
    </StoreList>
  );
}

function ProfileSetDialog({ set, onClose }: { set?: ProfileSet; onClose: () => void }) {
  const { groups } = useSuspenseQuery(storeQuery).data;
  const [name, setName] = useState(set?.name ?? "");
  const [group, setGroup] = useState(set?.group ?? groups.at(-1)?.code ?? 0);
  const [pictures, setPictures] = useState<ReadonlyMap<number, string>>(
    () => new Map(set?.pictures.map(({ member, picture }) => [member, picture])),
  );
  const upload = useChange({
    change: async ({ member, file }: { member: number; file: File }) => ({
      member,
      path: await uploadPicture("profilePicture", file),
    }),
    onSuccess: ({ member, path }) => {
      if (path === null) toast.error(REFUSALS.unusable_picture);
      else setPictures((current) => new Map(current).set(member, path));
    },
  });
  const members = groups.find(({ code }) => code === group)?.members ?? [];
  const isLive = set?.status === "live";
  /** Players who have the set have these, so they have to stay. */
  const isFixed = (member: number) =>
    isLive && set.pictures.some((picture) => picture.member === member);

  return (
    <StoreDialog
      item="profile_set"
      saved={set}
      title={set?.name ?? "New set of profile pictures"}
      description={
        isLive
          ? "Players who have this set see other pictures after the next publication. They do not get the ones you add."
          : "Nobody sees it until it is published."
      }
      finished={
        pictures.size === 0
          ? missing("Add at least one picture.")
          : {
              kind: "ready",
              design: {
                name,
                group,
                pictures: members.flatMap(({ code: member }) => {
                  const picture = pictures.get(member);
                  return picture === undefined ? [] : [{ member, picture }];
                }),
              },
            }
      }
      save={(design) => $saveProfileSet({ data: { code: set?.code ?? null, design } })}
      onClose={onClose}
    >
      <ItemNameField value={name} onChange={setName} />
      {set === undefined && (
        <Choice
          label="Album"
          value={group}
          choices={groups.map(({ code, name: label }) => ({ value: code, label }))}
          onChange={(chosen) => {
            setGroup(chosen);
            setPictures(new Map());
          }}
        >
          Players find the pictures there. This cannot be changed later.
        </Choice>
      )}
      <FieldSet>
        <FieldLegend>Pictures</FieldLegend>
        <FieldDescription>
          Choose square photos of the faces. The panel cuts the circle. Members without a picture
          are left out. Players get {DUPLICATE_DIAMONDS.profilePicture} diamonds for each picture
          they have already.
        </FieldDescription>
        <div className="flex flex-wrap gap-4">
          {members.map(({ code, name: label }) => {
            const picture = pictures.get(code);
            return (
              <Field key={code} className="w-20! items-center gap-1 text-center">
                <PictureInput
                  label={label}
                  picture={picture === undefined ? null : addressOf(picture)}
                  isPending={upload.isPending && upload.variables.member === code}
                  className="size-20! rounded-full"
                  onPick={(file) => upload.mutate({ member: code, file })}
                />
                <span>{label}</span>
                {picture !== undefined && !isFixed(code) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove the picture of ${label}`}
                    onClick={() =>
                      setPictures((current) => {
                        const left = new Map(current);
                        left.delete(code);
                        return left;
                      })
                    }
                  >
                    Remove
                  </Button>
                )}
              </Field>
            );
          })}
        </div>
      </FieldSet>
    </StoreDialog>
  );
}
