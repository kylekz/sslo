import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sortFiles } from "@/lib/song-files";
import { GENRES, type SongDetails } from "@sslo/content/catalog";
import { useId } from "react";

/** What the game says about a song. The form around it sends the values. */
export function SongFacts({
  name,
  details,
}: {
  name?: string;
  details?: Pick<SongDetails, "trackNumber" | "releasedOn" | "genre">;
}) {
  const id = useId();
  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${id}-name`}>Title</FieldLabel>
        <Input
          id={`${id}-name`}
          name="name"
          required
          maxLength={60}
          pattern="[^<>]*\S[^<>]*"
          title="Without < and >"
          defaultValue={name}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor={`${id}-track`}>Track number</FieldLabel>
          <Input
            id={`${id}-track`}
            name="trackNumber"
            type="number"
            required
            min={1}
            max={99}
            defaultValue={details?.trackNumber}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-released`}>Released on</FieldLabel>
          <Input
            id={`${id}-released`}
            name="releasedOn"
            type="date"
            required
            defaultValue={details?.releasedOn}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-genre`}>Genre</FieldLabel>
          <NativeSelect
            id={`${id}-genre`}
            name="genre"
            className="w-full"
            defaultValue={details?.genre ?? 0}
          >
            {GENRES.map((genre, index) => (
              <NativeSelectOption key={genre} value={index}>
                {genre}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
    </>
  );
}

/** The five files of a song. They are in two folders, so what is picked later adds to what is there. */
export function SongFiles({
  files,
  onPick,
}: {
  files: ReturnType<typeof sortFiles> | undefined;
  onPick: (files: ReturnType<typeof sortFiles>) => void;
}) {
  const id = useId();
  return (
    <Field data-invalid={(files !== undefined && files.missing.length > 0) || undefined}>
      <FieldLabel htmlFor={id}>Files</FieldLabel>
      <Input
        id={id}
        type="file"
        multiple
        required
        accept=".ogg,.seq"
        onChange={(event) =>
          onPick(sortFiles([...(files?.found.values() ?? []), ...(event.target.files ?? [])]))
        }
      />
      <FieldDescription>
        {files !== undefined && files.missing.length > 0
          ? `Still missing: ${files.missing.join(", ")}. Choose them as well.`
          : "The .ogg files are in content/songs, and the .seq files in custom/songs. Choose one after the other."}
      </FieldDescription>
    </Field>
  );
}
