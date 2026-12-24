import { EmptyRow } from "@/components/empty-row";
import { PrizeFields } from "@/components/prize-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { prizeNames } from "@/lib/describe";
import { newPrizes } from "@/lib/new-prizes";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { percentOf, totalWeight } from "@sslo/content/boxes";
import { type BoxOption, describePrize, type Prize } from "@sslo/content/prizes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";

type BoxPrize = BoxOption["prize"];

/** Boxes cannot hold a choice between cards, which only works in a message, or another box. */
const isForBox = (prize: Prize): prize is BoxPrize =>
  prize.kind !== "card_choice" && prize.kind !== "box";

/** The texts of the game cannot name wallpapers and pictures, so boxes do not offer them. */
const KINDS = new Set<Prize["kind"]>(["pack", "single_cards", "power_ups"]);

/** What can be in a box, with how likely each thing is. */
export function BoxEditor({
  contents,
  onChange,
}: {
  contents: ReadonlyArray<BoxOption>;
  onChange: (contents: ReadonlyArray<BoxOption>) => void;
}) {
  const options = useSuspenseQuery(prizeOptionsQuery).data;
  const [open, setOpen] = useState<number>();
  const names = prizeNames(options);
  const total = totalWeight(contents);
  const shown = open === undefined ? undefined : contents[open];
  const kinds: ReadonlyArray<{ readonly label: string; readonly prize: Prize }> = [
    { label: "Diamonds or points", prize: { kind: "currency", currency: "diamond", quantity: 10 } },
    ...newPrizes(options).filter(({ prize }) => KINDS.has(prize.kind)),
    { label: "Theme exchangers", prize: { kind: "theme_changer", quantity: 1 } },
  ];

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>What it can hold</TableHead>
              <TableHead>Weight</TableHead>
              <TableHead className="text-right">Chance</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contents.map(({ weight, prize }, index) => {
              const text = describePrize(prize, names);
              return (
                <TableRow key={index}>
                  <TableCell className="whitespace-normal first-letter:uppercase">{text}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      className="w-24"
                      aria-label={`Weight of ${text}`}
                      required
                      min={0.001}
                      step="any"
                      value={Number.isNaN(weight) ? "" : weight}
                      onChange={(event) =>
                        onChange(
                          contents.with(index, { prize, weight: event.target.valueAsNumber }),
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number.isNaN(total) ? "" : `${percentOf(weight, total)}%`}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(index)}>
                      Change
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onChange(contents.toSpliced(index, 1))}
                    >
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {contents.length === 0 && <EmptyRow columns={4}>Nothing is in this box.</EmptyRow>}
          </TableBody>
        </Table>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="outline" className="self-start" />}
        >
          Add to the box
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-auto">
          {kinds.map(({ label, prize }) => (
            <DropdownMenuItem
              key={label}
              onClick={() => {
                if (!isForBox(prize)) return;
                onChange([...contents, { weight: 1, prize }]);
                setOpen(contents.length);
              }}
            >
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {open !== undefined && shown !== undefined && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setOpen(undefined)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>In the box</DialogTitle>
              <DialogDescription className="first-letter:uppercase">
                {describePrize(shown.prize, names)}
              </DialogDescription>
            </DialogHeader>
            <PrizeFields
              prize={shown.prize}
              options={options}
              onChange={(prize) => {
                if (isForBox(prize)) onChange(contents.with(open, { ...shown, prize }));
              }}
            />
            <DialogFooter>
              <Button type="button" onClick={() => setOpen(undefined)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
