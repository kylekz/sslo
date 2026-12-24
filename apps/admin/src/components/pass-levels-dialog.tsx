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
import { FieldDescription, FieldGroup } from "@/components/ui/field";
import { useChange } from "@/hooks/use-change";
import { formatNumber, plural } from "@/lib/format";
import { $fetchStarPass } from "@/lib/functions/passes";
import { changeLevels } from "@/lib/passes";
import { eventsQuery, missionOptionsQuery } from "@/lib/queries/content";
import { MOST_LEVELS, PassLevel, pointsForAll } from "@sslo/content/passes";
import type { Prize } from "@sslo/content/prizes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Schema } from "effect";
import { useState } from "react";

type Levels = ReadonlyArray<PassLevel>;

const areUsable = Schema.is(
  Schema.Array(PassLevel).check(Schema.isMinLength(2), Schema.isMaxLength(MOST_LEVELS)),
);

const CHANGES = [
  { value: "points", label: "Points, going up step by step" },
  { value: "free", label: "Free rewards" },
  { value: "premium", label: "Premium rewards" },
  { value: "count", label: "How many levels there are" },
  { value: "copy", label: "Copy from another star pass" },
] as const;
type Kind = (typeof CHANGES)[number]["value"];

/** Fills many levels at once, so that nobody has to write each of them. */
export function PassLevelsDialog({
  levels,
  onSave,
  onClose,
}: {
  levels: Levels;
  onSave: (levels: Levels) => void;
  onClose: () => void;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const passes = useSuspenseQuery(eventsQuery).data.filter(({ kind }) => kind === "star_pass");
  const [kind, setKind] = useState<Kind>("points");
  const [range, setRange] = useState({ from: 1, to: levels.length, every: 5 });
  const [steps, setSteps] = useState({ first: 30, more: 10, after: 2 });
  const [prize, setPrize] = useState<Prize>({
    kind: "currency",
    currency: "diamond",
    quantity: 50,
  });
  const [isNothing, setIsNothing] = useState(false);
  const [count, setCount] = useState(levels.length);
  const [source, setSource] = useState(passes[0]?.code ?? 0);
  const [what, setWhat] = useState<"all" | "points" | "rewards">("all");

  const { from, to, every } = range;
  const isRange = kind === "points" || kind === "free" || kind === "premium";
  /** The levels after the change. A copy has to be loaded first. */
  const changed = ((): Levels | undefined => {
    switch (kind) {
      case "points":
        return changeLevels(levels, { kind, from, to, ...steps });
      case "free":
        return changeLevels(levels, { kind, from, to, every, prize: isNothing ? null : prize });
      case "premium":
        return changeLevels(levels, { kind, from, to, every, prize });
      case "count":
        return Number.isInteger(count) && count <= MOST_LEVELS
          ? changeLevels(levels, { kind, count })
          : [];
      case "copy":
        return undefined;
    }
  })();
  const copy = useChange({
    change: () => $fetchStarPass({ data: { code: source } }),
    onSuccess: (pass) => onSave(changeLevels(levels, { kind: "copy", source: pass.levels, what })),
  });

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Change many levels</DialogTitle>
          <DialogDescription>
            Do this as often as you like, such as for every level first and then for every fifth.
            Nothing is saved until you save the pass.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            // A form inside another one would submit that as well
            submitted.stopPropagation();
            if (changed === undefined) copy.mutate();
            else onSave(changed);
          }}
        >
          <FieldGroup>
            <Choice label="What to change" value={kind} choices={CHANGES} onChange={setKind} />
            {isRange && (
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField
                  label="From level"
                  unit={`of ${levels.length}`}
                  min={1}
                  max={levels.length}
                  value={from}
                  onChange={(value) => setRange((current) => ({ ...current, from: value }))}
                />
                <NumberField
                  label="To level"
                  unit={`of ${levels.length}`}
                  min={1}
                  max={levels.length}
                  value={to}
                  onChange={(value) => setRange((current) => ({ ...current, to: value }))}
                />
              </div>
            )}
            {kind === "points" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <NumberField
                  label="The first ones need"
                  unit="points"
                  min={1}
                  max={10_000}
                  value={steps.first}
                  onChange={(first) => setSteps((current) => ({ ...current, first }))}
                />
                <NumberField
                  label="Then add"
                  unit="points"
                  max={1_000}
                  value={steps.more}
                  onChange={(more) => setSteps((current) => ({ ...current, more }))}
                />
                <NumberField
                  label="After every"
                  unit="levels"
                  min={1}
                  max={MOST_LEVELS}
                  value={steps.after}
                  onChange={(after) => setSteps((current) => ({ ...current, after }))}
                />
              </div>
            )}
            {(kind === "free" || kind === "premium") && (
              <>
                <NumberField
                  label="One of how many levels"
                  unit="levels"
                  description="1 for all of them, or 5 for every fifth, starting with the first one above."
                  min={1}
                  max={MOST_LEVELS}
                  value={every}
                  onChange={(value) => setRange((current) => ({ ...current, every: value }))}
                />
                {kind === "free" && (
                  <SwitchField
                    label="No free reward on these levels"
                    isOn={isNothing}
                    onChange={setIsNothing}
                  />
                )}
                {(kind === "premium" || !isNothing) && (
                  <PrizeChoice prize={prize} options={options} onChange={setPrize} />
                )}
              </>
            )}
            {kind === "count" && (
              <NumberField
                label="Number of levels"
                unit="levels"
                description="New ones are like the last one. Fewer levels cut off the end."
                min={2}
                max={MOST_LEVELS}
                value={count}
                onChange={setCount}
              />
            )}
            {kind === "copy" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Choice
                  label="Star pass"
                  value={source}
                  choices={passes.map(({ code, name }) => ({ value: code, label: name }))}
                  onChange={setSource}
                />
                <Choice
                  label="What"
                  value={what}
                  choices={[
                    { value: "all", label: "All its levels, instead of these" },
                    { value: "points", label: "Only the points" },
                    { value: "rewards", label: "Only the rewards and their pictures" },
                  ]}
                  onChange={setWhat}
                />
              </div>
            )}
            {changed !== undefined && areUsable(changed) && (
              <FieldDescription>
                {plural(changed.length, "level")} then, and the last one needs{" "}
                {formatNumber(pointsForAll(changed))} points.
              </FieldDescription>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={copy.isPending || (changed !== undefined && !areUsable(changed))}
            >
              Change them
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
