import { SwitchField } from "@/components/switch-field";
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
import { bannerOf, canRun, type EventSummary } from "@/lib/events";
import { formatNumber, plural } from "@/lib/format";
import { $addEvent, $moveEvent } from "@/lib/functions/events";
import { newsPicture } from "@/lib/pictures";
import { contentQuery, eventsQuery, missionOptionsQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import { uploadPicture } from "@/lib/uploads";
import { daysOfRun } from "@sslo/content/calendars";
import { type EventRun, isRunOf } from "@sslo/content/events";
import type { ScheduledTheme } from "@sslo/content/GameContent";
import {
  addDays,
  dayAt,
  KoreanMinute,
  minuteAt,
  momentOf,
  startOfDay,
} from "@sslo/content/koreanDays";
import { pointsForAll, pointsInRun } from "@sslo/content/passes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Schema } from "effect";
import { useId, useState } from "react";
import { toast } from "sonner";

/** Most events of the original game ran for two or three weeks, and ended at two in the afternoon. */
const firstTimes = (now: number): Times => ({
  startsAt: minuteAt(now),
  endsAt: `${addDays(dayAt(now), 14)}T14:00`,
});

type Times = Pick<EventRun, "startsAt" | "endsAt">;

const isSame = (one: EventSummary, other: EventSummary): boolean =>
  one.kind === other.kind && one.code === other.code;

/** Whether a theme is on sale during a part of the event. */
const isOnSale = ({ startsOn, endsOn }: ScheduledTheme, { startsAt, endsAt }: Times): boolean =>
  startOfDay(startsOn) < momentOf(endsAt) && momentOf(startsAt) < startOfDay(endsOn);

/** Puts an event on the schedule, or changes when a run of it begins and ends. */
export function EventDialog({
  run,
  first,
  onClose,
}: {
  /** The run to move. Without one, a new one is added. */
  run?: EventRun;
  /** The event to start with. */
  first?: EventSummary;
  onClose: () => void;
}) {
  const events = useSuspenseQuery(eventsQuery).data;
  const { now } = useSuspenseQuery(contentQuery).data;
  const id = useId();
  const [event, setEvent] = useState<EventSummary | null>(
    (run === undefined ? first : events.find((candidate) => isRunOf(run, candidate))) ?? null,
  );
  const [times, setTimes] = useState(() =>
    run === undefined ? firstTimes(now) : { startsAt: run.startsAt, endsAt: run.endsAt },
  );
  const banner = event && bannerOf(event);
  /** Undefined until somebody decides. Without a banner, players would have no way to open a calendar. */
  const [wantsNews, setWantsNews] = useState<boolean>();
  const hasNews = wantsNews ?? event?.kind === "calendar";
  const save = useChange({
    change: async () => {
      if (run !== undefined) return $moveEvent({ data: { id: run.id, times } });
      if (event === null) throw new Error("the button is off without an event");
      const picture = hasNews
        ? await uploadPicture("newsBanner", await newsPicture(event.name, banner))
        : null;
      if (hasNews && picture === null) return "unusable_picture";
      return $addEvent({
        data: {
          kind: event.kind,
          event: event.code,
          times,
          banner: picture === null ? null : { name: event.name, picture },
        },
      });
    },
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
            {run === undefined && <EventChoice event={event} onChange={setEvent} />}
            {banner !== null && <img src={banner} alt="" className="rounded-md border" />}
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
              In Korean time. The game shows these dates in its texts, but leaves out the minutes in
              its list of events.
            </FieldDescription>
            {event !== null && <EventNotes event={event} times={times} />}
            {run === undefined && (
              <NewsField
                isCalendar={event?.kind === "calendar"}
                isOn={hasNews}
                onChange={setWantsNews}
              />
            )}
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

function EventChoice({
  event,
  onChange,
}: {
  event: EventSummary | null;
  onChange: (event: EventSummary | null) => void;
}) {
  const events = useSuspenseQuery(eventsQuery).data;
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Event</FieldLabel>
      <Combobox
        items={events.filter(canRun)}
        value={event}
        onValueChange={onChange}
        itemToStringLabel={({ name }) => name}
        isItemEqualToValue={isSame}
      >
        <ComboboxInput id={id} placeholder="Search events" />
        <ComboboxContent>
          <ComboboxEmpty>No event has that name.</ComboboxEmpty>
          <ComboboxList>
            {(item: EventSummary) => (
              <ComboboxItem key={`${item.kind} ${item.code}`} value={item}>
                {item.name}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}

/** What an admin should know about these dates. */
function EventNotes({ event, times }: { event: EventSummary; times: Times }) {
  const { draft } = useSuspenseQuery(contentQuery).data;
  const { themes } = useSuspenseQuery(missionOptionsQuery).data;
  /** Limited themes that missions ask for, and that players could not get meanwhile. */
  const missing = themes.filter(
    ({ code, isLimited, release }) =>
      isLimited &&
      "themes" in event &&
      event.themes.includes(code) &&
      !draft.themes.some((theme) => theme.release === release && isOnSale(theme, times)),
  );
  return (
    <>
      {missing.length > 0 && (
        <FieldDescription>
          Its missions ask for cards of {missing.map(({ name }) => name).join(", ")}. That is
          limited, so put it on the schedule for these days as well.
        </FieldDescription>
      )}
      {event.kind === "star_pass" && <PassPoints pass={event.points} times={times} />}
      {event.kind === "calendar" && <CalendarLength days={event.days} times={times} />}
    </>
  );
}

/** Whether the event gets a banner in the lobby in the same step. */
function NewsField({
  isCalendar,
  isOn,
  onChange,
}: {
  isCalendar: boolean;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <>
      <SwitchField label="Show a banner in the lobby" isOn={isOn} onChange={onChange} />
      <FieldDescription>
        It is there as long as the event, and opens it. The panel draws it with the name, and you
        can change it on the page News.
      </FieldDescription>
      {isCalendar && !isOn && (
        <FieldError>
          Players can only open a calendar from a banner. Make one on the page News.
        </FieldError>
      )}
    </>
  );
}

const isMinute = Schema.is(KoreanMinute);

/** Says whether there are enough days for all of a calendar. */
function CalendarLength({ days, times }: { days: number; times: Times }) {
  if (!isMinute(times.startsAt) || !isMinute(times.endsAt)) return null;
  const spare = daysOfRun(times) - days;
  return spare < 0 ? (
    <FieldError>
      This is {plural(-spare, "day")} too short for its {plural(days, "day")}, so nobody could get
      all gifts. Let it run for longer.
    </FieldError>
  ) : (
    <FieldDescription>
      Players get its {plural(days, "day")} of gifts{" "}
      {spare === 0 ? "if they come every day" : `even if they miss ${plural(spare, "day")}`}.
    </FieldDescription>
  );
}

/** Compares what the missions of a star pass give in this time with what its last level needs. */
function PassPoints({
  pass,
  times,
}: {
  pass: Extract<EventSummary, { kind: "star_pass" }>["points"];
  times: Times;
}) {
  // A date is empty while somebody changes it
  if (!isMinute(times.startsAt) || !isMinute(times.endsAt)) return null;
  const given = pointsInRun(pass, times);
  const needed = pointsForAll(pass.levels);
  return (
    <>
      <FieldDescription>
        Missions give up to {formatNumber(given)} points in this time, and the last level needs{" "}
        {formatNumber(needed)}.
      </FieldDescription>
      {given < needed && (
        <FieldError>
          Nobody could finish this star pass without buying levels. Let it run for longer, or change
          its missions or levels.
        </FieldError>
      )}
    </>
  );
}
