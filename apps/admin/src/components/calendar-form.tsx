import { CalendarDaysEditor } from "@/components/calendar-days";
import { TextFields } from "@/components/text-fields";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { plural } from "@/lib/format";
import { missionOptionsQuery } from "@/lib/queries/content";
import type { CalendarDesign } from "@/lib/server/calendarLibrary.server";
import type { CalendarDay } from "@sslo/content/calendars";
import { PERIOD } from "@sslo/content/events";
import type { EventText } from "@sslo/content/texts";
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

const text = (english: string): EventText => ({ english, korean: null });

const POINTS: CalendarDay = [{ kind: "currency", currency: "rhythm_point", quantity: 2_000 }];

const NEW_CALENDAR: CalendarDesign = {
  name: text(""),
  description: text(`Come back every day for a gift!\n${PERIOD}`),
  help: text(
    [
      "※ Each day that you play opens the next gift.",
      "※ Take a gift on the day that you open it, or anytime later until the event ends.",
      "※ Gifts are no longer available after the event ends.",
    ].join("\n"),
  ),
  days: Array.from({ length: 10 }, () => POINTS),
};

/** Everything about an attendance calendar but its dates. */
export function CalendarForm({
  calendar = NEW_CALENDAR,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  /** The calendar to change, or to start a new one from. */
  calendar?: CalendarDesign;
  submitLabel: string;
  isPending: boolean;
  onSubmit: (design: CalendarDesign) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const [draft, setDraft] = useState(calendar);
  const change = (changed: Partial<CalendarDesign>) =>
    setDraft((current) => ({ ...current, ...changed }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        const { name, description, help, days } = draft;
        onSubmit({ name, description, help, days });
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
            <TextFields
              label="Name"
              maxLength={60}
              text={draft.name}
              onChange={(name) => change({ name })}
            />
            <TextFields
              label="Above the days"
              maxLength={300}
              isLong
              text={draft.description}
              onChange={(description) => change({ description })}
            >
              There is room for two or three lines.
            </TextFields>
            <TextFields
              label="Help"
              maxLength={800}
              isLong
              text={draft.help}
              onChange={(help) => change({ help })}
            />
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{plural(draft.days.length, "day")}</CardTitle>
          <CardDescription>
            Each day that a player comes opens the next one. They can take it until the event ends,
            so a missed day only costs time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CalendarDaysEditor
            days={draft.days}
            options={options}
            onChange={(days) => change({ days })}
          />
        </CardContent>
        <CardFooter className="flex-wrap gap-2">
          <Button type="submit" disabled={isPending}>
            {submitLabel}
          </Button>
          {children}
        </CardFooter>
      </Card>
    </form>
  );
}
