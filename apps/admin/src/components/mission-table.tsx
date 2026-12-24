import { EmptyRow } from "@/components/empty-row";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { textOf } from "@/lib/missions";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { EventText } from "@sslo/content/texts";

/** The missions of a tab, a day or a week, in the order that players see them. */
export function MissionTable<
  // Null for one that is not saved yet
  Mission extends {
    readonly code: number | null;
    readonly title: EventText;
    readonly text: EventText;
  },
>({
  missions,
  counts,
  worth,
  describeWorth,
  empty,
  onOpen,
  onChange,
}: {
  missions: ReadonlyArray<Mission>;
  /** How often each mission has to be done. */
  counts: ReadonlyArray<number>;
  /** What missions give here, such as "Reward". */
  worth: string;
  describeWorth: (mission: Mission) => string;
  empty: string;
  onOpen: (index: number, mission: Mission) => void;
  onChange: (missions: ReadonlyArray<Mission>) => void;
}) {
  const move = (index: number, by: number) => {
    const mission = missions[index];
    if (mission === undefined) return;
    onChange(missions.toSpliced(index, 1).toSpliced(index + by, 0, mission));
  };

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Mission</TableHead>
            <TableHead>{worth}</TableHead>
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
                    {describeWorth(mission)}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpen(index, mission)}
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
                          onChange(missions.toSpliced(index + 1, 0, { ...mission, code: null }))
                        }
                      >
                        Copy
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => onChange(missions.toSpliced(index, 1))}
                      >
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            );
          })}
          {missions.length === 0 && <EmptyRow columns={3}>{empty}</EmptyRow>}
        </TableBody>
      </Table>
    </div>
  );
}
