import { NumberField } from "@/components/number-field";
import { PassLevelsDialog } from "@/components/pass-levels-dialog";
import { PrizeChoice } from "@/components/prize-choice";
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
import { UploadedPicture } from "@/components/uploaded-picture";
import { prizeNames } from "@/lib/describe";
import { formatNumber, plural } from "@/lib/format";
import { englishAddressOf } from "@/lib/picture-address";
import { missionOptionsQuery } from "@/lib/queries/content";
import { allPoints, PassLevel } from "@sslo/content/passes";
import { describePrize, type Prize } from "@sslo/content/prizes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Schema } from "effect";
import { useState } from "react";

type Levels = ReadonlyArray<PassLevel>;

const isLevel = Schema.is(PassLevel);

/** What a level gives for free when an admin adds something to one that had nothing. */
const FREE_REWARD: Prize = { kind: "currency", currency: "rhythm_point", quantity: 1_000 };

/** The levels of a star pass with their rewards. */
export function PassLevels({
  levels,
  onChange,
}: {
  levels: Levels;
  onChange: (levels: Levels) => void;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const names = prizeNames(options);
  const [open, setOpen] = useState<{ readonly index: number; readonly level: PassLevel }>();
  const [isChangingMany, setIsChangingMany] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Levels</CardTitle>
        <CardDescription>
          {plural(levels.length, "level")}, {formatNumber(allPoints(levels))} points to fill them
          all. Players start on level 1, so they can take its rewards at once. The game calls levels
          Tiers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="max-h-[32rem] overflow-y-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Level</TableHead>
                <TableHead>Points to the next</TableHead>
                <TableHead>Free reward</TableHead>
                <TableHead>Premium reward</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {levels.map((level, index) => (
                <TableRow key={index}>
                  <TableCell className="font-medium">{index + 1}</TableCell>
                  <TableCell>{formatNumber(level.points)}</TableCell>
                  <TableCell className="whitespace-normal">
                    {level.free === null ? (
                      <span className="text-muted-foreground">Nothing</span>
                    ) : (
                      <span className="inline-block first-letter:uppercase">
                        {describePrize(level.free, names)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="flex items-center gap-2">
                      {level.preview !== null && (
                        <img
                          src={englishAddressOf(level.preview)}
                          alt=""
                          loading="lazy"
                          className="h-10 rounded-sm bg-neutral-800"
                        />
                      )}
                      <span className="inline-block first-letter:uppercase">
                        {describePrize(level.premium, names)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Change level ${index + 1}`}
                      onClick={() => setOpen({ index, level })}
                    >
                      Change
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      <CardFooter>
        <Button type="button" variant="outline" onClick={() => setIsChangingMany(true)}>
          Change many levels
        </Button>
      </CardFooter>
      {open !== undefined && (
        <LevelDialog
          level={open.level}
          number={open.index + 1}
          isLast={open.index === levels.length - 1}
          onSave={(level) => {
            onChange(levels.with(open.index, level));
            setOpen(undefined);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
      {isChangingMany && (
        <PassLevelsDialog
          levels={levels}
          onSave={(changed) => {
            onChange(changed);
            setIsChangingMany(false);
          }}
          onClose={() => setIsChangingMany(false)}
        />
      )}
    </Card>
  );
}

function LevelDialog({
  level: saved,
  number,
  isLast,
  onSave,
  onClose,
}: {
  level: PassLevel;
  number: number;
  isLast: boolean;
  onSave: (level: PassLevel) => void;
  onClose: () => void;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const [level, setLevel] = useState(saved);
  const change = (changed: Partial<PassLevel>) =>
    setLevel((current) => ({ ...current, ...changed }));

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Level {number}</DialogTitle>
          <DialogDescription>
            Wallpapers and profile pictures only show as a present, so give them a picture.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(submitted) => {
            submitted.preventDefault();
            // A form inside another one would submit that as well
            submitted.stopPropagation();
            onSave(level);
          }}
        >
          <FieldGroup>
            <NumberField
              label={isLast ? "Points to fill its bar" : `Points from here to level ${number + 1}`}
              unit="points"
              min={1}
              max={10_000}
              value={level.points}
              onChange={(points) => change({ points })}
            />
            <FieldSet>
              <FieldLegend>Free reward</FieldLegend>
              <SwitchField
                label="Everyone gets something"
                isOn={level.free !== null}
                onChange={(isOn) => change({ free: isOn ? (saved.free ?? FREE_REWARD) : null })}
              />
              {level.free !== null && (
                <PrizeChoice
                  prize={level.free}
                  options={options}
                  onChange={(free) => change({ free })}
                />
              )}
            </FieldSet>
            <FieldSet>
              <FieldLegend>Premium reward</FieldLegend>
              <PrizeChoice
                prize={level.premium}
                options={options}
                onChange={(premium) => change({ premium })}
              />
              {!isLast && (
                <div className="flex max-w-40 flex-col gap-2">
                  <UploadedPicture
                    label="Picture"
                    hint="Shows it next to the levels until players are there, 190 × 201"
                    className="aspect-[190/201]"
                    kind="passPreview"
                    isLocalized
                    path={level.preview}
                    onUpload={(preview) => change({ preview })}
                  />
                  {level.preview !== null && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => change({ preview: null })}
                    >
                      Remove the picture
                    </Button>
                  )}
                </div>
              )}
            </FieldSet>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isLevel(level)}>
              Done
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
