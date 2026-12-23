import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { useId } from "react";

/** A whole number with its unit. An empty field is NaN, which the browser only submits if it is optional. */
export function NumberField({
  label,
  description,
  unit,
  value,
  onChange,
  min = 0,
  max,
  isOptional = false,
}: {
  label: string;
  description?: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max: number;
  isOptional?: boolean;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={id}
          type="number"
          inputMode="numeric"
          required={!isOptional}
          placeholder={isOptional ? "0" : undefined}
          min={min}
          max={max}
          value={Number.isNaN(value) ? "" : value}
          onChange={(event) => onChange(event.target.valueAsNumber)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>{unit}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      {description !== undefined && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}
