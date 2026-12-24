import { CalendarDaysEditor, CalendarDayTable } from "@/components/calendar-days";
import { NumberField } from "@/components/number-field";
import { Page } from "@/components/page";
import { SwitchField } from "@/components/switch-field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { useChange } from "@/hooks/use-change";
import { plural } from "@/lib/format";
import { $savePlayerGifts } from "@/lib/functions/calendars";
import { contentQuery, prizeOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import { type Comeback, COMEBACK_LASTS, type WelcomeCalendar } from "@sslo/content/calendars";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

export const Route = createFileRoute("/_admin/welcome")({
  loader: ({ context: { queryClient } }) => queryClient.query(prizeOptionsQuery),
  component: Welcome,
});

function Welcome() {
  const { welcome, comeback } = useSuspenseQuery(contentQuery).data.draft;
  return (
    <Page
      title="Welcome gifts"
      description="One gift a day for players who are new or come back. They get it by themselves, without an event."
    >
      <WelcomeForm key={JSON.stringify(welcome)} saved={welcome} />
      <ComebackForm key={JSON.stringify(comeback)} saved={comeback} />
    </Page>
  );
}

const useSave = () =>
  useChange({
    change: (data: { welcome: WelcomeCalendar } | { comeback: Comeback }) =>
      $savePlayerGifts({ data }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });

/** The key of these forms changes with what is saved, so they always start from there. */
function WelcomeForm({ saved }: { saved: WelcomeCalendar }) {
  const options = useSuspenseQuery(prizeOptionsQuery).data;
  const [welcome, setWelcome] = useState(saved);
  const change = (changed: Partial<WelcomeCalendar>) =>
    setWelcome((current) => ({ ...current, ...changed }));
  const save = useSave();
  const { lasts, days } = welcome;

  return (
    <Card>
      <CardHeader>
        <CardTitle>New players</CardTitle>
        <CardDescription>
          The lobby has a button for this calendar until its last day. Each day that a player comes
          opens the next gift.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          save.mutate({ welcome });
        }}
      >
        <CardContent className="flex flex-col gap-4">
          <SwitchField
            label="Give these gifts to new players"
            isOn={welcome.isOn}
            onChange={(isOn) => change({ isOn })}
          />
          <NumberField
            label="How long"
            unit="days"
            description="The day that they sign up on is the first one. Somebody who has played for longer gets nothing, also right after you switch this on."
            min={1}
            max={365}
            value={lasts}
            onChange={(value) => change({ lasts: value })}
          />
          {lasts < days.length && (
            <FieldError>
              Nobody could get the last gift, because there are {plural(days.length, "day")} of
              gifts.
            </FieldError>
          )}
          <CalendarDaysEditor
            days={days}
            options={options}
            onChange={(changed) => change({ days: changed })}
          />
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending || lasts < days.length}>
            Save to draft
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function ComebackForm({ saved }: { saved: Comeback }) {
  const options = useSuspenseQuery(prizeOptionsQuery).data;
  const [comeback, setComeback] = useState(saved);
  const change = (changed: Partial<Comeback>) =>
    setComeback((current) => ({ ...current, ...changed }));
  const save = useSave();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Returning players</CardTitle>
        <CardDescription>
          The game opens a window with the gift of the day by itself. Players have {COMEBACK_LASTS}{" "}
          days for all of them.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          save.mutate({ comeback });
        }}
      >
        <CardContent className="flex flex-col gap-4">
          <SwitchField
            label="Give these gifts to returning players"
            isOn={comeback.isOn}
            onChange={(isOn) => change({ isOn })}
          />
          <NumberField
            label="Away for"
            unit="days"
            description="Without starting the game once."
            min={2}
            max={365}
            value={comeback.daysAway}
            onChange={(daysAway) => change({ daysAway })}
          />
          <CalendarDayTable
            days={comeback.gifts.map((gift) => [gift])}
            options={options}
            most={1}
            onChange={(days) => change({ gifts: days.flat() })}
          />
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending}>
            Save to draft
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
