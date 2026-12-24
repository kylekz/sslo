import { CalendarDaysDialog } from "@/components/calendar-days-dialog";
import { PrizeChoice } from "@/components/prize-choice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type CalendarDays, calendarKinds } from "@/lib/calendars";
import { prizeNames, type PrizeOptions } from "@/lib/describe";
import { CalendarDay, MOST_IN_CALENDAR_DAY } from "@sslo/content/calendars";
import { describePrize, type Prize } from "@sslo/content/prizes";
import { Schema } from "effect";
import { useState } from "react";

/** Days with their gifts, one below the other. */
export function CalendarDayTable({
  days,
  options,
  most = MOST_IN_CALENDAR_DAY,
  onChange,
}: {
  days: CalendarDays;
  options: PrizeOptions;
  /** How many gifts a day can have. */
  most?: number;
  onChange: (days: CalendarDays) => void;
}) {
  const names = prizeNames(options);
  const [open, setOpen] = useState<{ readonly index: number; readonly gifts: CalendarDay }>();
  return (
    <>
      <div className="max-h-[32rem] overflow-y-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Day</TableHead>
              <TableHead>Gifts</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {days.map((gifts, index) => (
              <TableRow key={index}>
                <TableCell className="font-medium">{index + 1}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="inline-block first-letter:uppercase">
                    {gifts.map((gift) => describePrize(gift, names)).join(", ")}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Change day ${index + 1}`}
                    onClick={() => setOpen({ index, gifts })}
                  >
                    Change
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {open !== undefined && (
        <DayDialog
          gifts={open.gifts}
          number={open.index + 1}
          options={options}
          most={most}
          onSave={(gifts) => {
            onChange(days.with(open.index, gifts));
            setOpen(undefined);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

/** The table with a button that fills many days at once. */
export function CalendarDaysEditor({
  days,
  options,
  onChange,
}: {
  days: CalendarDays;
  options: PrizeOptions;
  onChange: (days: CalendarDays) => void;
}) {
  const [isChangingMany, setIsChangingMany] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <CalendarDayTable days={days} options={options} onChange={onChange} />
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => setIsChangingMany(true)}
      >
        Change many days
      </Button>
      {isChangingMany && (
        <CalendarDaysDialog
          days={days}
          options={options}
          onSave={(changed) => {
            onChange(changed);
            setIsChangingMany(false);
          }}
          onClose={() => setIsChangingMany(false)}
        />
      )}
    </div>
  );
}

const isDay = Schema.is(CalendarDay);

function DayDialog({
  gifts: saved,
  number,
  options,
  most,
  onSave,
  onClose,
}: {
  gifts: CalendarDay;
  number: number;
  options: PrizeOptions;
  most: number;
  onSave: (gifts: CalendarDay) => void;
  onClose: () => void;
}) {
  // A number that is being typed can be missing for a moment
  const [gifts, setGifts] = useState<ReadonlyArray<Prize>>(saved);
  const kinds = calendarKinds(options);
  const [first] = kinds;
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Day {number}</DialogTitle>
          <DialogDescription>
            {most === 1
              ? "Players get one gift."
              : `Players get up to ${most} gifts at once. More than one show as a present.`}{" "}
            Wallpapers and profile pictures are missing here, because the game would show nothing to
            players who have them already.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            // A form inside another one would submit that as well
            submitted.stopPropagation();
            if (isDay(gifts)) onSave(gifts);
          }}
        >
          <FieldGroup>
            {gifts.map((gift, index) => (
              <FieldSet key={index}>
                {most > 1 && <FieldLegend>Gift {index + 1}</FieldLegend>}
                <PrizeChoice
                  prize={gift}
                  options={options}
                  kinds={kinds}
                  onChange={(changed) => setGifts(gifts.with(index, changed))}
                />
                {gifts.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => setGifts(gifts.toSpliced(index, 1))}
                  >
                    Remove
                  </Button>
                )}
              </FieldSet>
            ))}
            {gifts.length < most && first !== undefined && (
              <Button
                type="button"
                variant="outline"
                className="self-start"
                onClick={() => setGifts([...gifts, first.prize])}
              >
                Add another gift
              </Button>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isDay(gifts)}>
              Done
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
