import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { namePictures } from "@/lib/pictures";
import { edgesQuery, groupsQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";

/** The name of a theme, its group and how its cards look. The kind can only be picked while making it. */
export function ThemeForm({
  theme,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  /** What an existing theme has. */
  theme?: {
    readonly name: string;
    readonly edges: number;
    readonly isLimited: boolean;
    readonly group: { readonly code: number };
  };
  submitLabel: string;
  isPending: boolean;
  /** The form holds everything the server functions need, including the name as pictures. */
  onSubmit: (form: FormData) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const id = useId();
  const [name, setName] = useState(theme?.name ?? "");
  const [groupCode, setGroupCode] = useState(theme?.group.code);
  const [edgesCode, setEdgesCode] = useState(theme?.edges ?? 0);
  const [isLimited, setIsLimited] = useState(theme?.isLimited ?? true);
  const groups = useSuspenseQuery(groupsQuery).data;
  const edges = useSuspenseQuery(edgesQuery).data;
  const chosen = edges.find(({ code }) => code === edgesCode);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const { smallName, largeName } = await namePictures(name.trim(), isLimited);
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
        <Field>
          <FieldLabel htmlFor={`${id}-group`}>Group</FieldLabel>
          <NativeSelect
            id={`${id}-group`}
            name="group"
            className="w-full"
            value={groupCode}
            onChange={(event) => setGroupCode(Number(event.target.value))}
          >
            {groups.map(({ code, name: group }) => (
              <NativeSelectOption key={code} value={code}>
                {group}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            {theme !== undefined && groupCode !== theme.group.code
              ? "The cards move to the same artists in this group. Artists who are not in it lose theirs, and players who own one get another regular card of the same artist."
              : "Its cards are for the members of this group, and count in its songs."}
          </FieldDescription>
        </Field>
        {theme === undefined && (
          <Field>
            <FieldLabel htmlFor={`${id}-kind`}>Kind</FieldLabel>
            <NativeSelect
              id={`${id}-kind`}
              name="kind"
              className="w-full"
              value={isLimited ? "limited" : "regular"}
              onChange={(event) => setIsLimited(event.target.value === "limited")}
            >
              <NativeSelectOption value="limited">Limited</NativeSelectOption>
              <NativeSelectOption value="regular">Regular</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>
              {isLimited
                ? "Only sold in limited packs, on the days you put it on the schedule."
                : "In every card pack from the day it comes out."}
            </FieldDescription>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-edges`}>Card edges</FieldLabel>
          <NativeSelect
            id={`${id}-edges`}
            name="edges"
            className="w-full"
            value={edgesCode}
            onChange={(event) => setEdgesCode(Number(event.target.value))}
          >
            {edges.map(({ code, name: edgesName }) => (
              <NativeSelectOption key={code} value={code}>
                {edgesName}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <div className="flex gap-1">
            {chosen?.pictures.map(({ grade, picture }) => (
              <img
                key={grade}
                src={picture}
                alt={`Grade ${grade}`}
                className="w-16 min-w-0 rounded-md bg-muted"
              />
            ))}
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={isPending}>
            {submitLabel}
          </Button>
          {children}
        </div>
      </FieldGroup>
    </form>
  );
}
