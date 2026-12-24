import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EventText } from "@sslo/content/texts";
import { type ReactNode, useId } from "react";

/** A text in English, and in Korean if somebody translates it. */
export function TextFields({
  label,
  text: { english, korean },
  maxLength,
  isLong = false,
  onChange,
  children,
}: {
  label: string;
  text: EventText;
  maxLength: number;
  isLong?: boolean;
  onChange: (text: EventText) => void;
  /** Explains the text. */
  children?: ReactNode;
}) {
  const id = useId();
  const Control = isLong ? Textarea : Input;
  // The game would read these as formatting instead of showing them
  const clean = (value: string) => value.replaceAll(/[<>]/g, "");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field>
        <FieldLabel htmlFor={`${id}-english`}>{label}</FieldLabel>
        <Control
          id={`${id}-english`}
          required
          maxLength={maxLength}
          value={english}
          onChange={({ target }: { target: { value: string } }) =>
            onChange({ korean, english: clean(target.value) })
          }
        />
        {children !== undefined && <FieldDescription>{children}</FieldDescription>}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-korean`}>In Korean</FieldLabel>
        <Control
          id={`${id}-korean`}
          lang="ko"
          maxLength={maxLength}
          value={korean ?? ""}
          onChange={({ target }: { target: { value: string } }) =>
            onChange({ english, korean: clean(target.value) || null })
          }
        />
      </Field>
    </div>
  );
}
