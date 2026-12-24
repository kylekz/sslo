import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useId } from "react";

/** The name of something players see. The game would read angle brackets as formatting. */
export function NameField({
  name,
  value,
  onChange,
}: {
  /** Needed where the browser collects the fields of the form. */
  name?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Name</FieldLabel>
      <Input
        id={id}
        name={name}
        required
        maxLength={30}
        pattern="[^<>]*\S[^<>]*"
        title="Without < and >"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}
