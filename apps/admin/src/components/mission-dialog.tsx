import { Choice } from "@/components/choice";
import { GoalFields } from "@/components/goal-fields";
import { NumberField } from "@/components/number-field";
import { PrizeChoice } from "@/components/prize-choice";
import { TextFields } from "@/components/text-fields";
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
  type AnyMission,
  isUsableGoal,
  kindOf,
  type MissionOptions,
  type MissionPlace,
  type MissionTask,
  suggestFor,
} from "@/lib/missions";
import {
  COUNT,
  type MissionLink,
  PassMission,
  TODAYS_GROUP,
  TODAYS_SONG,
} from "@sslo/content/missions";
import { Prize } from "@sslo/content/prizes";
import type { EventText } from "@sslo/content/texts";
import { Equal, Schema } from "effect";
import { type ReactNode, useState } from "react";

const isPrize = Schema.is(Prize);
const isPoints = Schema.is(PassMission.fields.points);

const LINKS = {
  songs: {
    label: "The list of songs",
    link: { kind: "songs", songs: { kind: "any" }, difficulty: null },
  },
  card_packs: { label: "Card packs in the shop", link: { kind: "shop", tab: "card_packs" } },
  limited_packs: {
    label: "Limited packs, while there are any",
    link: { kind: "shop", tab: "limited_packs" },
  },
  cards: { label: "The player’s cards", link: { kind: "cards" } },
  none: { label: "Nowhere, without a button", link: null },
} as const satisfies Record<string, { label: string; link: MissionLink | null }>;

/** What an admin wrote instead of what the panel suggests. */
type OwnWords = {
  readonly title: EventText | undefined;
  readonly text: EventText | undefined;
  /** Null means that there is no button. */
  readonly link: MissionLink | null | undefined;
};

const NOTHING_OWN: OwnWords = { title: undefined, text: undefined, link: undefined };

type DialogProps = {
  readonly options: MissionOptions;
  readonly title: string;
  readonly onClose: () => void;
  /** More fields, or buttons next to the one that saves. */
  readonly children?: ReactNode;
};

/** Everything about one mission: what to do, the reward, the texts and where "Go" leads. */
export function MissionDialog({
  mission,
  place,
  onSave,
  ...dialog
}: DialogProps & {
  mission: AnyMission;
  place: Exclude<MissionPlace, "pass">;
  onSave: (mission: AnyMission) => void;
}) {
  const [reward, setReward] = useState(mission.reward);
  return (
    <TaskDialog
      {...dialog}
      task={mission}
      place={place}
      isReady={isPrize(reward)}
      gain={<PrizeChoice prize={reward} options={dialog.options} onChange={setReward} />}
      onSave={(task) => onSave({ ...task, reward })}
    />
  );
}

/** The same for a mission of a star pass, which gives points. */
export function PassMissionDialog({
  mission,
  onSave,
  ...dialog
}: DialogProps & {
  mission: MissionTask & { readonly points: number };
  onSave: (mission: MissionTask & { readonly points: number }) => void;
}) {
  const [points, setPoints] = useState(mission.points);
  return (
    <TaskDialog
      {...dialog}
      task={mission}
      place="pass"
      isReady={isPoints(points)}
      gain={
        <NumberField
          label="Points for the pass"
          unit="points"
          min={1}
          max={10_000}
          value={points}
          onChange={setPoints}
        />
      }
      onSave={(task) => onSave({ ...task, points })}
    />
  );
}

function TaskDialog({
  task,
  place,
  options,
  title,
  gain,
  isReady,
  onSave,
  onClose,
  children,
}: DialogProps & {
  task: MissionTask;
  place: MissionPlace;
  /** The fields for what players get. */
  gain: ReactNode;
  /** Whether those fields are complete. */
  isReady: boolean;
  onSave: (task: MissionTask) => void;
}) {
  const [goal, setGoal] = useState(task.goal);
  /** What the admin wrote. Everything else follows the goal. */
  const [own, setOwn] = useState<OwnWords>(() => {
    const before = suggestFor(task.goal, place, options);
    const { title: heading, text, link: to } = task;
    return {
      title: Equal.equals(heading, before.title) ? undefined : heading,
      text: Equal.equals(text, before.text) ? undefined : text,
      link: Equal.equals(to, before.link) ? undefined : to,
    };
  });
  const suggested = suggestFor(goal, place, options);
  const link = Object.entries(LINKS).find(([, choice]) => Equal.equals(choice.link, own.link));

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            The server counts what players do. The game shows the text and how far they are.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            // A form inside another one would submit that as well
            submitted.stopPropagation();
            onSave({
              goal,
              title: own.title ?? suggested.title,
              text: own.text ?? suggested.text,
              link: own.link === undefined ? suggested.link : own.link,
            });
          }}
        >
          <FieldGroup>
            <FieldSet>
              <FieldLegend>Goal</FieldLegend>
              <GoalFields
                goal={goal}
                place={place}
                options={options}
                onChange={(changed) => {
                  setGoal(changed);
                  // Nothing written for another kind of goal still fits
                  if (kindOf(changed) !== kindOf(goal)) setOwn(NOTHING_OWN);
                }}
              />
            </FieldSet>
            <FieldSet>
              <FieldLegend>Reward</FieldLegend>
              {gain}
            </FieldSet>
            <FieldSet>
              <FieldLegend>Texts</FieldLegend>
              <TextFields
                label="Title"
                maxLength={60}
                text={own.title ?? suggested.title}
                onChange={(changed) => setOwn((current) => ({ ...current, title: changed }))}
              />
              <TextFields
                label="Text"
                maxLength={300}
                text={own.text ?? suggested.text}
                onChange={(changed) => setOwn((current) => ({ ...current, text: changed }))}
              >
                {COUNT} stands for how often.
                {place === "daily" &&
                  ` ${TODAYS_GROUP} and ${TODAYS_SONG} stand for today’s album and song.`}
              </TextFields>
              {own.text !== undefined && own.text.english !== suggested.text.english && (
                <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  <span>Suggested: {suggested.text.english}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setOwn((current) => ({ ...current, text: undefined }))}
                  >
                    Use it
                  </Button>
                </div>
              )}
              <Choice
                label="Where “Go” leads"
                value={own.link === undefined ? "auto" : (link?.[0] ?? "own")}
                choices={[
                  { value: "auto", label: "To where players can do it" },
                  ...Object.entries(LINKS).map(([value, choice]) => ({
                    value,
                    label: choice.label,
                  })),
                  ...(own.link !== undefined && link === undefined
                    ? [{ value: "own", label: "To a certain song or album, as before" }]
                    : []),
                ]}
                onChange={(value) => {
                  const chosen = Object.entries(LINKS).find(([name]) => name === value);
                  if (value === "own") return;
                  setOwn((current) => ({ ...current, link: chosen?.[1].link }));
                }}
              />
            </FieldSet>
            {children}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isReady || !isUsableGoal(place, goal)}>
              Done
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
