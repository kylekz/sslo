import { Choice } from "@/components/choice";
import { NumberField } from "@/components/number-field";
import { PrizeChoice } from "@/components/prize-choice";
import { SwitchField } from "@/components/switch-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { type CalendarDays, calendarKinds, changeDays } from "@/lib/calendars";
import type { PrizeOptions } from "@/lib/describe";
import {
  AttendanceCalendar,
  MOST_CALENDAR_DAYS,
  MOST_IN_CALENDAR_DAY,
} from "@sslo/content/calendars";
import { CalendarPrize, type Prize } from "@sslo/content/prizes";
import { Schema } from "effect";
import { useState } from "react";

const areUsable = Schema.is(AttendanceCalendar.fields.days);
const isUsable = Schema.is(CalendarPrize);

const CHANGES = [
  { value: "gift", label: "What the days give" },
  { value: "count", label: "How many days there are" },
] as const;

/** Fills many days at once, so that nobody has to write each of them. */
export function CalendarDaysDialog({
  days,
  options,
  onSave,
  onClose,
}: {
  days: CalendarDays;
  options: PrizeOptions;
  onSave: (days: CalendarDays) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<(typeof CHANGES)[number]["value"]>("gift");
  const [range, setRange] = useState({ from: 1, to: days.length, every: 1 });
  const [prize, setPrize] = useState<Prize>({
    kind: "currency",
    currency: "rhythm_point",
    quantity: 2_000,
  });
  const [more, setMore] = useState(0);
  const [isExtra, setIsExtra] = useState(false);
  const [count, setCount] = useState(days.length);

  /** The days after the change. Undefined while a number is missing. */
  const changed = ((): CalendarDays | undefined => {
    if (kind === "count")
      return Number.isInteger(count) && count <= MOST_CALENDAR_DAYS
        ? changeDays(days, { kind, count })
        : undefined;
    return isUsable(prize) && range.every > 0
      ? changeDays(days, { kind, ...range, prize, more, isExtra })
      : undefined;
  })();
  const isReady = changed !== undefined && areUsable(changed);

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Change many days</DialogTitle>
          <DialogDescription>
            Do this as often as you like, such as for every day first and then for every seventh.
            Nothing is saved until you save the calendar.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            // A form inside another one would submit that as well
            submitted.stopPropagation();
            if (isReady) onSave(changed);
          }}
        >
          <FieldGroup>
            <Choice label="What to change" value={kind} choices={CHANGES} onChange={setKind} />
            {kind === "count" ? (
              <NumberField
                label="Number of days"
                unit="days"
                description="New ones are like the last one. Fewer days cut off the end."
                min={1}
                max={MOST_CALENDAR_DAYS}
                value={count}
                onChange={setCount}
              />
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <NumberField
                    label="From day"
                    unit={`of ${days.length}`}
                    min={1}
                    max={days.length}
                    value={range.from}
                    onChange={(from) => setRange((current) => ({ ...current, from }))}
                  />
                  <NumberField
                    label="To day"
                    unit={`of ${days.length}`}
                    min={1}
                    max={days.length}
                    value={range.to}
                    onChange={(to) => setRange((current) => ({ ...current, to }))}
                  />
                  <NumberField
                    label="One of how many"
                    unit="days"
                    min={1}
                    max={MOST_CALENDAR_DAYS}
                    value={range.every}
                    onChange={(every) => setRange((current) => ({ ...current, every }))}
                  />
                </div>
                <PrizeChoice
                  prize={prize}
                  options={options}
                  kinds={calendarKinds(options)}
                  onChange={setPrize}
                />
                {"quantity" in prize && (
                  <NumberField
                    label="More each time"
                    unit="more"
                    description="What each of these days gives on top of the one before."
                    max={1_000_000}
                    value={more}
                    onChange={setMore}
                  />
                )}
                <SwitchField
                  label="Keep what these days give already"
                  isOn={isExtra}
                  onChange={setIsExtra}
                />
              </>
            )}
            {changed?.some((gifts) => gifts.length > MOST_IN_CALENDAR_DAY) && (
              <FieldError>A day can have {MOST_IN_CALENDAR_DAY} gifts at most.</FieldError>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isReady}>
              Change them
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
