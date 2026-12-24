import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { type ReactNode, useId } from "react";

type Choices<Value> = ReadonlyArray<{ readonly value: Value; readonly label: string }>;

/** A list of values, any of which can be picked. Long lists can have sections after the first few. */
export function Choice<Value extends string | number>({
  label,
  value,
  choices,
  sections = [],
  onChange,
  children,
}: {
  label: string;
  value: Value;
  choices: Choices<Value>;
  sections?: ReadonlyArray<{ readonly label: string; readonly choices: Choices<Value> }>;
  onChange: (value: Value) => void;
  /** Explains the choice. */
  children?: ReactNode;
}) {
  const id = useId();
  const all = [...choices, ...sections.flatMap((section) => section.choices)];
  const optionsOf = (some: Choices<Value>) =>
    some.map((choice) => (
      <NativeSelectOption key={choice.value} value={choice.value}>
        {choice.label}
      </NativeSelectOption>
    ));
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        value={value}
        onChange={(event) => {
          const chosen = all.find((choice) => `${choice.value}` === event.target.value);
          if (chosen !== undefined) onChange(chosen.value);
        }}
      >
        {optionsOf(choices)}
        {sections.map((section, index) => (
          // Two albums can have the same name
          <NativeSelectOptGroup key={index} label={section.label}>
            {optionsOf(section.choices)}
          </NativeSelectOptGroup>
        ))}
      </NativeSelect>
      {children !== undefined && <FieldDescription>{children}</FieldDescription>}
    </Field>
  );
}
