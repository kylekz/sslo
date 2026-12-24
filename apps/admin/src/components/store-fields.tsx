import { Choice } from "@/components/choice";
import { NumberField } from "@/components/number-field";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Price } from "@sslo/content/storeItems";
import { useId } from "react";

const CURRENCIES = [
  { value: "diamond", label: "Diamonds" },
  { value: "rhythm_point", label: "Rhythm points" },
] as const;

/** Longer than other names, because the original ones have an album in them too. */
export function ItemNameField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Name</FieldLabel>
      <Input
        id={id}
        required
        maxLength={60}
        pattern="[^<>]*\S[^<>]*"
        title="Without < and >"
        value={value}
        onChange={({ target }) => onChange(target.value)}
      />
    </Field>
  );
}

export function PriceFields({
  price,
  onChange,
}: {
  price: Price;
  onChange: (price: Price) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <NumberField
        label="Price"
        unit={price.currency === "diamond" ? "diamonds" : "rhythm points"}
        min={1}
        max={10_000_000}
        value={price.amount}
        onChange={(amount) => onChange({ ...price, amount })}
      />
      <Choice
        label="Paid with"
        value={price.currency}
        choices={CURRENCIES}
        onChange={(currency) => onChange({ ...price, currency })}
      />
    </div>
  );
}

/** When something is in the shop. An empty field is null, if it can be empty. */
export function SaleFields({
  startsAt,
  endsAt,
  isOptional = false,
  onChange,
}: {
  startsAt: string | null;
  endsAt: string | null;
  isOptional?: boolean;
  onChange: (times: { startsAt?: string | null; endsAt?: string | null }) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-start`}>Starts</FieldLabel>
          <Input
            id={`${id}-start`}
            type="datetime-local"
            required={!isOptional}
            value={startsAt ?? ""}
            onChange={({ target }) => onChange({ startsAt: target.value || null })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-end`}>Ends</FieldLabel>
          <Input
            id={`${id}-end`}
            type="datetime-local"
            required={!isOptional}
            value={endsAt ?? ""}
            onChange={({ target }) => onChange({ endsAt: target.value || null })}
          />
        </Field>
      </div>
      <FieldDescription>
        In Korean time.
        {isOptional && " Leave them empty to sell it from the next publication on, without an end."}
      </FieldDescription>
    </>
  );
}
