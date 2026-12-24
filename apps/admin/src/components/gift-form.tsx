import { NumberField } from "@/components/number-field";
import { PrizePicker } from "@/components/prize-picker";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { GiftRequest } from "@/lib/server/gifts.server";
import type { Prize } from "@sslo/content/prizes";
import { SecureRandom } from "effect/crypto";
import { type ReactNode, useId, useState } from "react";

const EMPTY = {
  diamonds: Number.NaN,
  rhythmPoints: Number.NaN,
  headphones: Number.NaN,
  themeChangers: Number.NaN,
};

/** The game would read these as formatting instead of showing them. */
const NO_BRACKETS = "[^<>]*";

/** Every form has its own ID. The server ignores a second gift with the same one. */
export function GiftForm({
  submitLabel,
  isPending,
  error,
  onSubmit,
  children,
}: {
  submitLabel: string;
  isPending: boolean;
  error?: string | false;
  onSubmit: (gift: GiftRequest) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const id = useId();
  // Browsers only have crypto.randomUUID with HTTPS or on localhost
  const [giftId] = useState(() => SecureRandom.uuidV4Unsafe());
  const [items, setItems] = useState(EMPTY);
  const [prizes, setPrizes] = useState<ReadonlyArray<Prize>>([]);
  const [subject, setSubject] = useState("A gift from the team");
  const [message, setMessage] = useState("");
  const [days, setDays] = useState(30);
  const item = (name: keyof typeof EMPTY) => ({
    isOptional: true,
    value: items[name],
    onChange: (value: number) => setItems((current) => ({ ...current, [name]: value })),
  });
  const isEmpty = prizes.length === 0 && Object.values(items).every((quantity) => !quantity);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          id: giftId,
          items: {
            diamonds: items.diamonds || 0,
            rhythmPoints: items.rhythmPoints || 0,
            headphones: items.headphones || 0,
            themeChangers: items.themeChangers || 0,
            prizes,
          },
          subject: subject.trim(),
          // The game needs a text, and shows both in the same place
          message: message.trim() || subject.trim(),
          days,
        });
      }}
    >
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField label="Diamonds" unit="diamonds" max={100_000} {...item("diamonds")} />
          <NumberField
            label="Rhythm points"
            unit="points"
            max={10_000_000}
            {...item("rhythmPoints")}
          />
          <NumberField label="Headphones" unit="headphones" max={10_000} {...item("headphones")} />
          <NumberField
            label="Theme exchangers"
            unit="exchangers"
            max={100}
            {...item("themeChangers")}
          />
        </div>
        <PrizePicker prizes={prizes} onChange={setPrizes} />
        <Field>
          <FieldLabel htmlFor={`${id}-subject`}>Title</FieldLabel>
          <Input
            id={`${id}-subject`}
            required
            maxLength={40}
            pattern={NO_BRACKETS}
            title="Without < and >"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-message`}>Message</FieldLabel>
          <Textarea
            id={`${id}-message`}
            maxLength={300}
            value={message}
            onChange={(event) => setMessage(event.target.value.replaceAll(/[<>]/g, ""))}
          />
        </Field>
        <NumberField
          label="Stays in the mailbox for"
          unit="days"
          min={1}
          max={365}
          value={days}
          onChange={setDays}
        />
        {error && <FieldError>{error}</FieldError>}
        <div className="flex gap-2">
          <Button type="submit" disabled={isEmpty || isPending}>
            {submitLabel}
          </Button>
          {children}
        </div>
      </FieldGroup>
    </form>
  );
}
