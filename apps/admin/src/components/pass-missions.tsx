import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { PassMissionDialog } from "@/components/mission-dialog";
import { MissionTable } from "@/components/mission-table";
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
import { formatNumber, plural } from "@/lib/format";
import { GOAL_KINDS, suggestFor } from "@/lib/missions";
import { missionOptionsQuery } from "@/lib/queries/content";
import type { PassMissionDesign, StarPassDesign } from "@/lib/server/starPassLibrary.server";
import { PassGoal } from "@sslo/content/missions";
import { allPoints, MOST_PASS_MISSIONS, MOST_WEEKS } from "@sslo/content/passes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Schema } from "effect";
import { type ReactNode, useState } from "react";

type Missions = ReadonlyArray<PassMissionDesign>;

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const isPassGoal = Schema.is(PassGoal);

const describePoints = (missions: Missions): string =>
  `${plural(missions.length, "mission")}, ${formatNumber(allPoints(missions))} points`;

/** The missions of each weekday and each week of a star pass. */
export function PassMissions({
  daily,
  weekly,
  onChange,
}: Pick<StarPassDesign, "daily" | "weekly"> & {
  onChange: (changed: Partial<Pick<StarPassDesign, "daily" | "weekly">>) => void;
}) {
  const [weekday, setWeekday] = useState(1);
  const today = daily[weekday] ?? [];
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Daily missions</CardTitle>
          <CardDescription>
            Each weekday has its own, which come back every week. They change at midnight in Korea,
            and what nobody claimed by then is lost.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Choice
            label="Weekday"
            value={weekday}
            choices={WEEKDAYS.map((name, value) => ({
              value,
              label: `${name}: ${describePoints(daily[value] ?? [])}`,
            }))}
            onChange={setWeekday}
          />
          <MissionList
            key={weekday}
            missions={today}
            empty="This day has no missions."
            onChange={(missions) => onChange({ daily: daily.with(weekday, missions) })}
          >
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onChange({
                  daily: daily.map((missions, day) =>
                    day === weekday
                      ? missions
                      : today.map((mission) => ({ ...mission, code: null })),
                  ),
                })
              }
            >
              Use these for every day
            </Button>
          </MissionList>
        </CardContent>
      </Card>
      {weekly.map((missions, index) => (
        // Weeks have no number of their own, and all their fields come from here
        <Card key={index}>
          <CardHeader>
            <CardTitle>Week {index + 1}</CardTitle>
            <CardDescription>
              {describePoints(missions)}. They stay until the pass ends.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MissionList
              missions={missions}
              empty="This week has no missions yet."
              onChange={(changed) => onChange({ weekly: weekly.with(index, changed) })}
            >
              <ConfirmButton
                label="Remove week"
                title={`Remove week ${index + 1}?`}
                description="Its missions go with it, and later weeks move up. Nothing is saved until you save the pass."
                isPending={false}
                onConfirm={() => onChange({ weekly: weekly.toSpliced(index, 1) })}
              />
            </MissionList>
          </CardContent>
        </Card>
      ))}
      {weekly.length < MOST_WEEKS && (
        <Card>
          <CardFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onChange({
                  weekly: [
                    ...weekly,
                    // Most passes have the same ones every week
                    (weekly.at(-1) ?? []).map((mission) => ({ ...mission, code: null })),
                  ],
                })
              }
            >
              Add a week
            </Button>
          </CardFooter>
        </Card>
      )}
    </>
  );
}

function MissionList({
  missions,
  empty,
  onChange,
  children,
}: {
  missions: Missions;
  empty: string;
  onChange: (missions: Missions) => void;
  /** More buttons next to the one that adds a mission. */
  children: ReactNode;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  /** The place of the mission that is open, or the end of the list for a new one. */
  const [open, setOpen] = useState<{
    readonly index: number;
    readonly mission: PassMissionDesign;
  }>();
  const isFull = missions.length >= MOST_PASS_MISSIONS;

  return (
    <div className="flex flex-col gap-4">
      <MissionTable
        missions={missions}
        counts={missions.map(({ goal }) => goal.count)}
        worth="Points"
        describeWorth={({ points }) => formatNumber(points)}
        empty={empty}
        onOpen={(index, mission) => setOpen({ index, mission })}
        onChange={(changed) => onChange(changed.slice(0, MOST_PASS_MISSIONS))}
      />
      <div className="flex flex-wrap gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button type="button" variant="outline" disabled={isFull} />}
          >
            Add a mission
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-auto">
            {GOAL_KINDS.pass.map(({ label, goal }) => (
              <DropdownMenuItem
                key={label}
                onClick={() => {
                  if (!isPassGoal(goal)) return;
                  const mission = { code: null, goal, points: 50 };
                  setOpen({
                    index: missions.length,
                    mission: { ...mission, ...suggestFor(goal, "pass", options) },
                  });
                }}
              >
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {children}
      </div>
      {open !== undefined && (
        <PassMissionDialog
          mission={open.mission}
          options={options}
          title={open.index === missions.length ? "New mission" : "Change the mission"}
          onSave={({ goal, ...mission }) => {
            if (!isPassGoal(goal)) return;
            const saved = { ...mission, goal, code: open.mission.code };
            onChange(missions.toSpliced(open.index, 1, saved));
            setOpen(undefined);
          }}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}
