import { BoxEditor } from "@/components/box-editor";
import { NumberField } from "@/components/number-field";
import { PictureInput } from "@/components/picture-input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formOf } from "@/lib/forms";
import { eventPictures } from "@/lib/pictures";
import type { EventDesign, EventDetails } from "@/lib/server/eventLibrary.server";
import { ORIGINAL_BOXES } from "@sslo/content/boxes";
import { type EventText, PERIOD } from "@sslo/content/events";
import { BoxOption } from "@sslo/content/prizes";
import { Schema } from "effect";
import { type ComponentProps, type ReactNode, useId, useState } from "react";

type PictureName = keyof typeof eventPictures;

/** A new picture in its final size, with an address to show it from before it is uploaded. */
type Picked = { readonly file: File; readonly preview: string };

/** A new event starts with the boxes and prices that all events of the original game had. */
const NEW_EVENT: EventDesign = {
  name: { english: "", korean: null },
  item: { english: "", korean: null },
  description: {
    english: `Collect them in songs and open boxes!\nEvent Period : ${PERIOD}\nTIP! Use the Magnifier icon to see what items might appear!`,
    korean: null,
  },
  help: {
    english: `Event Period : ${PERIOD}\n\nPlay songs, collect items and exchange them for boxes!`,
    korean: null,
  },
  normalBox: ORIGINAL_BOXES.normal,
  premiumBox: ORIGINAL_BOXES.premium,
};

const isUsable = Schema.is(Schema.Array(BoxOption).check(Schema.isMinLength(1)));

/** Everything about a collecting event but its dates. The form it makes has the pictures that are new. */
export function EventForm({
  event,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  event?: EventDetails;
  submitLabel: string;
  isPending: boolean;
  onSubmit: (form: FormData) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const [design, setDesign] = useState<EventDesign>(() => {
    if (event === undefined) return NEW_EVENT;
    const { name, item, description, help, normalBox, premiumBox } = event;
    return { name, item, description, help, normalBox, premiumBox };
  });
  const [picked, setPicked] = useState<Partial<Record<PictureName, Picked>>>({});
  const { normalBox, premiumBox } = design;

  const text = (name: "name" | "item" | "description" | "help") => ({
    text: design[name],
    onChange: (changed: EventText) => setDesign((current) => ({ ...current, [name]: changed })),
  });
  const picture = (name: PictureName) => ({
    picture: picked[name]?.preview ?? event?.[name] ?? null,
    onPick: async (chosen: File) => {
      const file = await eventPictures[name](chosen);
      const preview = URL.createObjectURL(file);
      setPicked((current) => ({ ...current, [name]: { file, preview } }));
    },
  });
  const setNormalBox = (changed: Partial<typeof normalBox>) =>
    setDesign((current) => ({ ...current, normalBox: { ...current.normalBox, ...changed } }));
  const setPremiumBox = (changed: Partial<typeof premiumBox>) =>
    setDesign((current) => ({ ...current, premiumBox: { ...current.premiumBox, ...changed } }));
  // An original event can go without a banner until somebody makes one
  const hasPictures =
    event !== undefined || (picked.itemPicture && picked.background && picked.banner) !== undefined;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        onSubmit(
          formOf({
            design: JSON.stringify(design),
            itemPicture: picked.itemPicture?.file,
            background: picked.background?.file,
            banner: picked.banner?.file,
          }),
        );
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Texts</CardTitle>
          <CardDescription>
            Players in Korean see the English text where the Korean one is empty. Write {PERIOD}{" "}
            where the dates go. They come from the schedule.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <TextFields label="Name" maxLength={60} {...text("name")} />
            <TextFields label="What players collect" maxLength={40} {...text("item")} />
            <TextFields
              label="In the window with the boxes"
              maxLength={500}
              isLong
              {...text("description")}
            />
            <TextFields label="In the list of events" maxLength={500} isLong {...text("help")} />
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pictures</CardTitle>
          <CardDescription>
            Click one to replace it. Banners and backgrounds are cropped to the shape that the game
            needs.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid items-start gap-4 sm:grid-cols-[8rem_1fr]">
          <EventPicture
            label="Item"
            hint="On the notes of a song. Use one with a transparent background"
            // Most of the picture is empty, so this shows the middle of it
            className="aspect-square bg-neutral-800 [&_img]:scale-350"
            {...picture("itemPicture")}
          />
          <div className="flex flex-col gap-4">
            <EventPicture
              label="Banner"
              hint="In the list of events, 1136 × 260"
              className="aspect-[1136/260]"
              {...picture("banner")}
            />
            <EventPicture
              label="Background"
              hint="Behind the boxes, 1100 × 590. Most original ones show a cross at the upper right, for closing the window"
              className="aspect-[1100/590]"
              {...picture("background")}
            />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Normal box</CardTitle>
          <CardDescription>Players can open it as often as they can pay for it.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <NumberField
              label="Price"
              unit="collected items"
              min={1}
              max={10_000}
              description="A song has up to 10 items on easy, 20 on normal and 30 on hard."
              value={normalBox.price}
              onChange={(price) => setNormalBox({ price })}
            />
            <BoxEditor
              contents={normalBox.contents}
              onChange={(contents) => setNormalBox({ contents })}
            />
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Premium box</CardTitle>
          <CardDescription>
            The first one of a day is free, and so is the next one after the wait. Until then it
            costs collected items or diamonds. Opening one in any way starts the wait again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                label="Price"
                unit="collected items"
                min={1}
                max={10_000}
                value={premiumBox.price}
                onChange={(price) => setPremiumBox({ price })}
              />
              <NumberField
                label="Or"
                unit="diamonds"
                min={1}
                max={10_000}
                value={premiumBox.diamonds}
                onChange={(diamonds) => setPremiumBox({ diamonds })}
              />
              <NumberField
                label="Wait for a free one"
                unit="hours"
                min={1}
                max={24}
                value={premiumBox.hours}
                onChange={(hours) => setPremiumBox({ hours })}
              />
              <NumberField
                label="Limit"
                unit="a day"
                min={1}
                max={100}
                value={premiumBox.perDay}
                onChange={(perDay) => setPremiumBox({ perDay })}
              />
            </div>
            <BoxEditor
              contents={premiumBox.contents}
              onChange={(contents) => setPremiumBox({ contents })}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="gap-2">
          <Button
            type="submit"
            disabled={
              isPending ||
              !hasPictures ||
              !isUsable(normalBox.contents) ||
              !isUsable(premiumBox.contents)
            }
          >
            {submitLabel}
          </Button>
          {children}
        </CardFooter>
      </Card>
    </form>
  );
}

/** A text in English, and in Korean if somebody translates it. */
function TextFields({
  label,
  text: { english, korean },
  maxLength,
  isLong = false,
  onChange,
}: {
  label: string;
  text: EventText;
  maxLength: number;
  isLong?: boolean;
  onChange: (text: EventText) => void;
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

function EventPicture({
  label,
  hint,
  ...input
}: { label: string; hint: string } & Pick<
  ComponentProps<typeof PictureInput>,
  "picture" | "className" | "onPick"
>) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <PictureInput label={label} {...input} />
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  );
}
