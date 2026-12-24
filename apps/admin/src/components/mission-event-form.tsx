import { ConfirmButton } from "@/components/confirm-button";
import { EmptyRow } from "@/components/empty-row";
import { EventPicture } from "@/components/event-form";
import { MissionDialog } from "@/components/mission-dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldGroup } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useChange } from "@/hooks/use-change";
import { prizeNames } from "@/lib/describe";
import { plural } from "@/lib/format";
import { formOf } from "@/lib/forms";
import { $uploadEventPicture } from "@/lib/functions/missions";
import { type AnyMission, GOAL_KINDS, suggestFor, textOf } from "@/lib/missions";
import { addressOf, englishAddressOf } from "@/lib/picture-address";
import { missionEventPictures } from "@/lib/pictures";
import { missionOptionsQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { MissionDesign, MissionEventDesign } from "@/lib/server/missionEventLibrary.server";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { PERIOD } from "@sslo/content/events";
import { EventGoal, type MissionEvent, missionsIn, MOST_TABS } from "@sslo/content/missions";
import { describePrize } from "@sslo/content/prizes";
import type { EventText } from "@sslo/content/texts";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Schema } from "effect";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

type Tab = MissionEventDesign["tabs"][number];

/** Pictures can still be missing in a new event. */
type Draft = Omit<MissionEventDesign, "banner" | "footer" | "backdrop" | "tabs"> & {
  readonly banner: string | null;
  readonly footer: string | null;
  readonly backdrop: string | null;
  readonly tabs: ReadonlyArray<Omit<Tab, "background"> & { readonly background: string | null }>;
};

const text = (english: string): EventText => ({ english, korean: null });

const newTab = (number: number): Draft["tabs"][number] => ({
  title: text(`Mission ${number}`),
  description: text(""),
  background: null,
  missions: [],
});

const NEW_EVENT: Draft = {
  name: text(""),
  help: text(
    `Event Period : ${PERIOD}\n\n※ You can redeem the item rewards only during the event period.`,
  ),
  banner: null,
  footer: null,
  backdrop: null,
  footerTitle: text("Event Reward"),
  tabs: [newTab(1)],
};

/** Undefined as long as something is missing that the game needs. */
const finished = (draft: Draft): MissionEventDesign | undefined => {
  const { banner, footer, backdrop } = draft;
  const tabs = draft.tabs.flatMap(({ background, ...tab }) =>
    background === null || tab.missions.length === 0 ? [] : [{ ...tab, background }],
  );
  return banner === null || footer === null || backdrop === null || tabs.length < draft.tabs.length
    ? undefined
    : { ...draft, banner, footer, backdrop, tabs };
};

/** How often each mission has to be done, which only depends on the missions. */
const countsIn = (tabs: Draft["tabs"]) => {
  const missions = missionsIn({
    tabs: tabs.map((tab) => ({
      ...tab,
      background: "",
      // The numbers only tell them apart here
      missions: tab.missions.map((mission, index) => ({ ...mission, code: index })),
    })),
  } satisfies Pick<MissionEvent, "tabs">);
  return tabs.map((_, index) =>
    missions.filter(({ tab }) => tab === index + 1).map(({ count }) => count),
  );
};

const isEventGoal = Schema.is(EventGoal);

/** Everything about an event with missions but its dates. */
export function MissionEventForm({
  event,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  /** The event to change, or to start a new one from. */
  event?: MissionEventDesign;
  submitLabel: string;
  isPending: boolean;
  onSubmit: (design: MissionEventDesign) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState<Draft>(event ?? NEW_EVENT);
  const design = finished(draft);
  const counts = countsIn(draft.tabs);
  const setTab = (index: number, changed: Partial<Draft["tabs"][number]>) =>
    setDraft((current) => ({
      ...current,
      tabs: current.tabs.map((tab, place) => (place === index ? { ...tab, ...changed } : tab)),
    }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        if (design !== undefined) onSubmit(design);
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
              onChange={(name) => setDraft((current) => ({ ...current, name }))}
            />
            <TextFields
              label="Help"
              maxLength={800}
              isLong
              text={draft.help}
              onChange={(help) => setDraft((current) => ({ ...current, help }))}
            />
            <TextFields
              label="Title of the last page"
              maxLength={30}
              text={draft.footerTitle}
              onChange={(footerTitle) => setDraft((current) => ({ ...current, footerTitle }))}
            />
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pictures</CardTitle>
          <CardDescription>
            Click one to replace it. They are cropped to the shape that the game needs.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid items-start gap-4 sm:grid-cols-2">
          <UploadedPicture
            label="Banner"
            hint="In the list of events and above the missions, 1136 × 260"
            className="aspect-[1136/260]"
            kind="eventBanner"
            isLocalized
            path={draft.banner}
            onUpload={(banner) => setDraft((current) => ({ ...current, banner }))}
          />
          <UploadedPicture
            label="Last page"
            hint="Below the missions, and alone on the last page, 1136 × 260. Mostly the best reward"
            className="aspect-[1136/260]"
            kind="eventBanner"
            isLocalized
            path={draft.footer}
            onUpload={(footer) => setDraft((current) => ({ ...current, footer }))}
          />
          <UploadedPicture
            label="Background"
            hint="Behind everything, 1136 × 640"
            className="aspect-[1136/640]"
            kind="eventBackdrop"
            isLocalized
            path={draft.backdrop}
            onUpload={(backdrop) => setDraft((current) => ({ ...current, backdrop }))}
          />
        </CardContent>
      </Card>
      {draft.tabs.map((tab, index) => (
        <TabCard
          // Tabs have no number of their own, and all their fields come from here
          key={index}
          tab={tab}
          number={index + 1}
          counts={counts[index] ?? []}
          onChange={(changed) => setTab(index, changed)}
          onRemove={
            draft.tabs.length > 1
              ? () =>
                  setDraft((current) => ({ ...current, tabs: current.tabs.toSpliced(index, 1) }))
              : undefined
          }
        />
      ))}
      <Card>
        <CardFooter className="flex-wrap gap-2">
          <Button type="submit" disabled={isPending || design === undefined}>
            {submitLabel}
          </Button>
          {draft.tabs.length < MOST_TABS && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  tabs: [...current.tabs, newTab(current.tabs.length + 1)],
                }))
              }
            >
              Add a tab
            </Button>
          )}
          {children}
          {design === undefined && (
            <span className="text-muted-foreground">
              Every tab needs a mission and a background, and the event all three pictures.
            </span>
          )}
        </CardFooter>
      </Card>
    </form>
  );
}

/** A picture that is kept as soon as it is picked, so that the form only has to hold its path. */
function UploadedPicture({
  kind,
  path,
  isLocalized = false,
  onUpload,
  ...picture
}: {
  label: string;
  hint: string;
  className: string;
  kind: keyof typeof missionEventPictures;
  path: string | null;
  /** Whether the game adds its language to the name of the file. */
  isLocalized?: boolean;
  onUpload: (path: string) => void;
}) {
  const upload = useChange({
    change: async (file: File) =>
      $uploadEventPicture({ data: formOf({ kind, file: await missionEventPictures[kind](file) }) }),
    onSuccess: (saved) => {
      if (saved === null) toast.error(REFUSALS.unusable_picture);
      else onUpload(saved);
    },
  });
  return (
    <EventPicture
      {...picture}
      picture={path && (isLocalized ? englishAddressOf(path) : addressOf(path))}
      isPending={upload.isPending}
      onPick={(file) => upload.mutate(file)}
    />
  );
}

function TabCard({
  tab,
  number,
  counts,
  onChange,
  onRemove,
}: {
  tab: Draft["tabs"][number];
  number: number;
  /** How often each mission has to be done. */
  counts: ReadonlyArray<number>;
  onChange: (changed: Partial<Draft["tabs"][number]>) => void;
  onRemove: (() => void) | undefined;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const names = prizeNames(options);
  /** The place of the mission that is open, or the end of the list for a new one. */
  const [open, setOpen] = useState<{ readonly index: number; readonly mission: MissionDesign }>();
  const { missions } = tab;

  const save = (mission: AnyMission) => {
    const { goal } = mission;
    if (open === undefined || !isEventGoal(goal)) return;
    const saved: MissionDesign = { ...mission, goal, code: open.mission.code };
    onChange({ missions: missions.toSpliced(open.index, 1, saved) });
    setOpen(undefined);
  };
  const add = (goal: EventGoal) =>
    setOpen({
      index: missions.length,
      mission: {
        code: null,
        goal,
        reward: { kind: "currency", currency: "rhythm_point", quantity: 2_000 },
        ...suggestFor(goal, "event", options),
      },
    });
  const move = (index: number, by: number) => {
    const mission = missions[index];
    if (mission === undefined) return;
    onChange({ missions: missions.toSpliced(index, 1).toSpliced(index + by, 0, mission) });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tab {number}</CardTitle>
        <CardDescription>{plural(missions.length, "mission")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FieldGroup>
          <TextFields
            label="Title"
            maxLength={30}
            text={tab.title}
            onChange={(title) => onChange({ title })}
          />
          <TextFields
            label="Above its missions"
            maxLength={200}
            text={tab.description}
            onChange={(description) => onChange({ description })}
          />
          <div className="max-w-60">
            <UploadedPicture
              label="Background"
              hint="Behind the missions of this tab, 1136 × 1134"
              className="aspect-[1136/1134]"
              kind="eventTab"
              path={tab.background}
              onUpload={(background) => onChange({ background })}
            />
          </div>
        </FieldGroup>
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mission</TableHead>
                <TableHead>Reward</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {missions.map((mission, index) => {
                const words = textOf(mission, counts[index] ?? 1);
                return (
                  <TableRow key={mission.code ?? `new ${index}`}>
                    <TableCell className="whitespace-normal">
                      <span className="font-medium">{words}</span>
                      <span className="block text-muted-foreground">{mission.title.english}</span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="inline-block first-letter:uppercase">
                        {describePrize(mission.reward, names)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setOpen({ index, mission })}
                      >
                        Change
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`More for ${words}`}
                            />
                          }
                        >
                          <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem disabled={index === 0} onClick={() => move(index, -1)}>
                            Move up
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={index === missions.length - 1}
                            onClick={() => move(index, 1)}
                          >
                            Move down
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              onChange({
                                missions: missions.toSpliced(index + 1, 0, {
                                  ...mission,
                                  code: null,
                                }),
                              })
                            }
                          >
                            Copy
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => onChange({ missions: missions.toSpliced(index, 1) })}
                          >
                            Remove
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
              {missions.length === 0 && (
                <EmptyRow columns={3}>This tab has no missions yet.</EmptyRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      <CardFooter className="gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
            Add a mission
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto">
            {GOAL_KINDS.event.map(({ label, goal }) => (
              <DropdownMenuItem key={label} onClick={() => isEventGoal(goal) && add(goal)}>
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {onRemove !== undefined && (
          <ConfirmButton
            label="Remove tab"
            title={`Remove ${tab.title.english}?`}
            description="Its missions go with it. Nothing is saved until you save the event."
            isPending={false}
            onConfirm={onRemove}
          />
        )}
      </CardFooter>
      {open !== undefined && (
        <MissionDialog
          mission={open.mission}
          place="event"
          options={options}
          title={open.mission.code === null ? "New mission" : "Change the mission"}
          onSave={save}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Card>
  );
}
