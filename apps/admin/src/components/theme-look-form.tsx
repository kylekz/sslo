import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { namePictures } from "@/lib/pictures";
import { framesQuery, gameQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";

/** The name of a theme and how its cards look. The group can only be picked while making it. */
export function ThemeLookForm({
  look,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  /** What an existing theme has. */
  look?: { readonly name: string; readonly frame: number };
  submitLabel: string;
  isPending: boolean;
  /** The form holds everything the server functions need, including the name as pictures. */
  onSubmit: (form: FormData) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const id = useId();
  const [name, setName] = useState(look?.name ?? "");
  const { groups } = useSuspenseQuery(gameQuery).data;
  const frames = useSuspenseQuery(framesQuery).data;

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const { smallName, largeName } = await namePictures(name.trim());
        form.set("smallName", smallName);
        form.set("largeName", largeName);
        onSubmit(form);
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
        {look === undefined && (
          <Field>
            <FieldLabel htmlFor={`${id}-group`}>Group</FieldLabel>
            <NativeSelect id={`${id}-group`} name="group" className="w-full">
              {groups.map(({ code, name }) => (
                <NativeSelectOption key={code} value={code}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>
              Its cards are for the members of this group, and count in its songs.
            </FieldDescription>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-frame`}>Card edges</FieldLabel>
          <NativeSelect
            id={`${id}-frame`}
            name="frame"
            className="w-full"
            defaultValue={look?.frame}
          >
            <NativeSelectOption value={0}>Basic</NativeSelectOption>
            {frames.map(({ frame, name }) => (
              <NativeSelectOption key={frame} value={frame}>
                Like {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={isPending}>
            {submitLabel}
          </Button>
          {children}
        </div>
      </FieldGroup>
    </form>
  );
}
