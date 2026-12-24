import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useChange } from "@/hooks/use-change";
import { $addEvent, $moveEvent } from "@/lib/functions/events";
import { contentQuery, eventsQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { EventSummary } from "@/lib/server/eventLibrary.server";
import type { EventRun } from "@sslo/content/events";
import { addDays, dayAt, minuteAt } from "@sslo/content/koreanDays";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";

/** Most events of the original game ran for two or three weeks, and ended at two in the afternoon. */
const firstTimes = (now: number): Pick<EventRun, "startsAt" | "endsAt"> => ({
  startsAt: minuteAt(now),
  endsAt: `${addDays(dayAt(now), 14)}T14:00`,
});

/** Puts an event on the schedule, or changes when a run of it begins and ends. */
export function EventDialog({
  run,
  code,
  onClose,
}: {
  /** The run to move. Without one, a new one is added. */
  run?: EventRun;
  /** The event to start with. */
  code?: number;
  onClose: () => void;
}) {
  const events = useSuspenseQuery(eventsQuery).data;
  const { now } = useSuspenseQuery(contentQuery).data;
  const id = useId();
  const [event, setEvent] = useState<EventSummary | null>(
    events.find((candidate) => candidate.code === (run?.event ?? code)) ?? null,
  );
  const [times, setTimes] = useState(() =>
    run === undefined ? firstTimes(now) : { startsAt: run.startsAt, endsAt: run.endsAt },
  );
  const save = useChange({
    change: () =>
      run === undefined
        ? $addEvent({ data: { event: event?.code ?? 0, times } })
        : $moveEvent({ data: { id: run.id, times } }),
    onSuccess: (result) => {
      if (result !== "saved") return;
      toast.success("Saved to the draft.");
      onClose();
    },
  });
  const problem =
    times.startsAt >= times.endsAt
      ? "It has to end after it starts."
      : save.data !== undefined && save.data !== "saved" && REFUSALS[save.data];

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {run === undefined ? "Run an event" : `Change the dates of ${event?.name}`}
          </DialogTitle>
          <DialogDescription>
            Players start with nothing, also if they were in the same event before.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            save.mutate();
          }}
        >
          <FieldGroup>
            {run === undefined && (
              <Field>
                <FieldLabel htmlFor={`${id}-event`}>Event</FieldLabel>
                <Combobox
                  items={events.filter(({ banner }) => banner !== null)}
                  value={event}
                  onValueChange={setEvent}
                  itemToStringLabel={({ name }) => name}
                  isItemEqualToValue={(one, other) => one.code === other.code}
                >
                  <ComboboxInput id={`${id}-event`} placeholder="Search events" />
                  <ComboboxContent>
                    <ComboboxEmpty>No event has that name.</ComboboxEmpty>
                    <ComboboxList>
                      {(item: EventSummary) => (
                        <ComboboxItem key={item.code} value={item}>
                          {item.name}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </Field>
            )}
            {event !== null && event.banner !== null && (
              <img src={event.banner} alt="" className="rounded-md border" />
            )}
            {(["startsAt", "endsAt"] as const).map((end) => (
              <Field key={end}>
                <FieldLabel htmlFor={`${id}-${end}`}>
                  {end === "startsAt" ? "Starts" : "Ends"}
                </FieldLabel>
                <Input
                  id={`${id}-${end}`}
                  type="datetime-local"
                  required
                  value={times[end]}
                  onChange={({ target }) =>
                    setTimes((current) => ({ ...current, [end]: target.value }))
                  }
                />
              </Field>
            ))}
            <FieldDescription>
              In Korean time. The game shows these dates in its texts.
            </FieldDescription>
            {problem && <FieldError>{problem}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={event === null || times.startsAt >= times.endsAt || save.isPending}
            >
              Save to draft
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
