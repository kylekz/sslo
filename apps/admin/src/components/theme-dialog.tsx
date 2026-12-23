import { ReleasePictures } from "@/components/release-pictures";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
import { useChange } from "@/hooks/use-change";
import { formatDate, formatDay, plural } from "@/lib/format";
import { $addTheme, $moveTheme, type ScheduleResult } from "@/lib/functions/content";
import { contentQuery, gameQuery } from "@/lib/queries/content";
import type { ReleaseInfo } from "@/lib/server/gameTables.server";
import { isOverlapping, type ScheduledTheme } from "@sslo/content/GameContent";
import { addDays, dayAt, daysBetween } from "@sslo/content/koreanDays";
import { isSameGroup } from "@sslo/content/releases";
import { useSuspenseQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useId, useState } from "react";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";

const PROBLEMS = {
  already_scheduled: "This theme is already on during some of these days.",
  not_in_draft: "Someone removed this theme in the meantime.",
} satisfies Record<Exclude<ScheduleResult, "saved">, string>;

const WEEK = 7;

/** Adds a theme to the schedule, or changes the days of one. */
export function ThemeDialog({
  theme,
  onClose,
}: {
  /** The theme to move. Without one, a new theme is added. */
  theme?: ScheduledTheme;
  onClose: () => void;
}) {
  const { releases } = useSuspenseQuery(gameQuery).data;
  const { draft, now } = useSuspenseQuery(contentQuery).data;
  const id = useId();
  const [release, setRelease] = useState<ReleaseInfo | null>(
    releases.find(({ code }) => code === theme?.release) ?? null,
  );
  // A new theme starts when the last one ends, which leaves no empty days
  const [range, setRange] = useState<DateRange | undefined>(() => {
    const tomorrow = addDays(dayAt(now), 1);
    const lastEnd =
      draft.themes
        .map(({ endsOn }) => endsOn)
        .toSorted()
        .at(-1) ?? tomorrow;
    const startsOn = theme?.startsOn ?? (lastEnd > tomorrow ? lastEnd : tomorrow);
    const endsOn = theme?.endsOn ?? addDays(startsOn, WEEK);
    return { from: parseISO(startsOn), to: parseISO(addDays(endsOn, -1)) };
  });
  const save = useChange({
    change: (dates: Pick<ScheduledTheme, "startsOn" | "endsOn">) =>
      theme === undefined
        ? $addTheme({ data: { release: release?.code ?? 0, dates } })
        : $moveTheme({ data: { id: theme.id, dates } }),
    onSuccess: (result) => {
      if (result !== "saved") return;
      toast.success("Saved to the draft.");
      onClose();
    },
  });

  const dates =
    range?.from && range.to
      ? {
          startsOn: format(range.from, "yyyy-MM-dd"),
          endsOn: addDays(format(range.to, "yyyy-MM-dd"), 1),
        }
      : undefined;
  const sameGroup =
    release !== null &&
    dates !== undefined &&
    draft.themes.find(
      (other) =>
        other.id !== theme?.id &&
        other.release !== release.code &&
        isSameGroup(other.release, release.code) &&
        isOverlapping(other, { ...other, ...dates }),
    );
  const problem = save.data !== undefined && save.data !== "saved" && PROBLEMS[save.data];

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {theme === undefined ? "Add a limited theme" : `Change the days of ${release?.name}`}
          </DialogTitle>
          <DialogDescription>
            Its cards are in the limited packs on these days, in Korean time.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          {theme === undefined && (
            <Field>
              <FieldLabel htmlFor={`${id}-theme`}>Theme</FieldLabel>
              <Combobox
                items={releases}
                value={release}
                onValueChange={setRelease}
                itemToStringLabel={({ name }) => name}
                filter={({ name, group }, query) =>
                  `${name} ${group}`.toLowerCase().includes(query.trim().toLowerCase())
                }
                isItemEqualToValue={(one, other) => one.code === other.code}
              >
                <ComboboxInput id={`${id}-theme`} placeholder="Search themes" />
                <ComboboxContent>
                  <ComboboxEmpty>No theme has that name.</ComboboxEmpty>
                  <ComboboxList>
                    {(item: ReleaseInfo) => (
                      <ComboboxItem key={item.code} value={item}>
                        {item.name}
                        <span className="ml-auto text-muted-foreground">{item.group}</span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
          )}
          {release !== null && (
            <div className="flex flex-col gap-2">
              <ReleasePictures release={release} size="large" />
              <p className="text-muted-foreground">
                {release.group}, {plural(release.cards, "card")}, first sold{" "}
                {formatDate(release.firstSoldAt)}
              </p>
            </div>
          )}
          <Field>
            <FieldLabel>Days</FieldLabel>
            <div className="flex justify-center rounded-md border">
              <Calendar
                mode="range"
                className="bg-transparent"
                defaultMonth={range?.from}
                selected={range}
                onSelect={setRange}
                weekStartsOn={1}
              />
            </div>
            {dates !== undefined && (
              <FieldDescription>
                {formatDay(dates.startsOn)} to {formatDay(addDays(dates.endsOn, -1))},{" "}
                {plural(daysBetween(dates.startsOn, dates.endsOn), "day")}
              </FieldDescription>
            )}
            {sameGroup && (
              <FieldDescription>
                {releases.find(({ code }) => code === sameGroup.release)?.name} is from the same
                group and is on at the same time.
              </FieldDescription>
            )}
            {problem && <FieldError>{problem}</FieldError>}
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={release === null || dates === undefined || save.isPending}
            onClick={() => dates !== undefined && save.mutate(dates)}
          >
            Save to draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
