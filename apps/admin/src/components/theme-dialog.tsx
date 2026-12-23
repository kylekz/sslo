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
import { contentQuery, themesQuery } from "@/lib/queries/content";
import type { Release } from "@/lib/server/themeLibrary.server";
import { type GameContent, isOverlapping, type ScheduledTheme } from "@sslo/content/GameContent";
import { addDays, dayAt, daysBetween } from "@sslo/content/koreanDays";
import { useSuspenseQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { useId, useState } from "react";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";

const PROBLEMS = {
  already_scheduled: "This theme is already on during some of these days.",
  not_in_draft: "Someone removed this theme in the meantime.",
  not_ready: "This theme has no cards yet, or is not a limited one.",
} satisfies Record<Exclude<ScheduleResult, "saved">, string>;

const WEEK = 7;

/** The days a theme has, or a free week for a new one. That starts when the last one ends, to leave no empty days. */
const firstRange = (draft: GameContent, now: number, theme?: ScheduledTheme): DateRange => {
  const tomorrow = addDays(dayAt(now), 1);
  const lastEnd =
    draft.themes
      .map(({ endsOn }) => endsOn)
      .toSorted()
      .at(-1) ?? tomorrow;
  const startsOn = theme?.startsOn ?? (lastEnd > tomorrow ? lastEnd : tomorrow);
  const endsOn = theme?.endsOn ?? addDays(startsOn, WEEK);
  return { from: parseISO(startsOn), to: parseISO(addDays(endsOn, -1)) };
};

/** Another theme of the same group, out of the ones that are on at the same time. */
const findSameGroup = (
  others: ReadonlyArray<ScheduledTheme>,
  { id, groupCode }: Release,
  releases: ReadonlyArray<Release>,
): Release | undefined =>
  releases.find(
    (candidate) =>
      candidate.id !== id &&
      candidate.groupCode === groupCode &&
      others.some((other) => other.release === candidate.id),
  );

/** Adds a theme to the schedule, or changes the days of one. */
export function ThemeDialog({
  theme,
  onClose,
}: {
  /** The theme to move. Without one, a new theme is added. */
  theme?: ScheduledTheme;
  onClose: () => void;
}) {
  const releases = useSuspenseQuery(themesQuery).data;
  const { draft, now } = useSuspenseQuery(contentQuery).data;
  const id = useId();
  const [release, setRelease] = useState<Release | null>(
    releases.find((candidate) => candidate.id === theme?.release) ?? null,
  );
  const [range, setRange] = useState<DateRange | undefined>(() => firstRange(draft, now, theme));
  const save = useChange({
    change: (dates: Pick<ScheduledTheme, "startsOn" | "endsOn">) =>
      theme === undefined
        ? $addTheme({ data: { release: release?.id ?? 0, dates } })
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
    findSameGroup(
      draft.themes.filter(
        (other) => other.id !== theme?.id && isOverlapping(other, { ...other, ...dates }),
      ),
      release,
      releases,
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
                // A new theme has nothing to sell until it has its first card
                items={releases.filter(({ isLimited, cards }) => isLimited && cards > 0)}
                value={release}
                onValueChange={setRelease}
                itemToStringLabel={({ name }) => name}
                filter={({ name, group }, query) =>
                  `${name} ${group}`.toLowerCase().includes(query.trim().toLowerCase())
                }
                isItemEqualToValue={(one, other) => one.id === other.id}
              >
                <ComboboxInput id={`${id}-theme`} placeholder="Search themes" />
                <ComboboxContent>
                  <ComboboxEmpty>No theme has that name.</ComboboxEmpty>
                  <ComboboxList>
                    {(item: Release) => (
                      <ComboboxItem key={item.id} value={item}>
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
              <ReleasePictures pictures={release.pictures} size="large" />
              <p className="text-muted-foreground">
                {release.group}, {plural(release.cards, "card")},{" "}
                {release.releasedAt === null
                  ? "new"
                  : `first sold ${formatDate(release.releasedAt)}`}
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
                {sameGroup.name} is from the same group and is on at the same time.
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
