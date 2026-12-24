import { Choice } from "@/components/choice";
import { ConfirmButton } from "@/components/confirm-button";
import { MissionDialog } from "@/components/mission-dialog";
import { NumberField } from "@/components/number-field";
import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  $changeMission,
  $createMission,
  $deleteMission,
  type $fetchMissions,
  $saveMissionPool,
} from "@/lib/functions/missions";
import { type AnyMission, GOAL_KINDS, suggestFor, textOf } from "@/lib/missions";
import { contentQuery, missionOptionsQuery, missionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { RegularMissionDesign } from "@/lib/server/missionLibrary.server";
import {
  DailyMission,
  type MissionPeriod,
  type MissionPool,
  TODAYS_GROUP,
  TODAYS_SONG,
  WeeklyMission,
} from "@sslo/content/missions";
import { describePrize } from "@sslo/content/prizes";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/missions")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.query(missionsQuery), queryClient.query(missionOptionsQuery)]),
  component: Missions,
});

type Mission = Awaited<ReturnType<typeof $fetchMissions>>[number];
type Use = Mission["use"];

const USES = {
  always: { label: "Always there", variant: "secondary" },
  pool: { label: "In the pool", variant: "outline" },
  never: { label: "Not in the game", variant: "ghost" },
} as const satisfies Record<Use, { label: string; variant: "secondary" | "outline" | "ghost" }>;

const PERIODS = {
  daily: { title: "Daily missions", description: "They start again at 2 in the morning in Korea." },
  weekly: {
    title: "Weekly missions",
    description: "They start again on Mondays at 2 in the morning in Korea.",
  },
} as const satisfies Record<MissionPeriod, { title: string; description: string }>;

const isDailyGoal = Schema.is(DailyMission.fields.goal);
const isWeeklyGoal = Schema.is(WeeklyMission.fields.goal);

/** Undefined for a goal that missions of the other period have. */
const designOf = (
  { goal, ...mission }: AnyMission,
  period: MissionPeriod,
  use: Use,
): RegularMissionDesign | undefined => {
  if (period === "daily") return isDailyGoal(goal) ? { ...mission, goal, period, use } : undefined;
  return isWeeklyGoal(goal) ? { ...mission, goal, period, use } : undefined;
};

type Open = {
  readonly period: MissionPeriod;
  readonly mission: AnyMission;
  /** Undefined for a new one. */
  readonly saved?: Mission;
};

function Missions() {
  const missions = useSuspenseQuery(missionsQuery).data;
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const { draft } = useSuspenseQuery(contentQuery).data;
  const [open, setOpen] = useState<Open>();
  const names = prizeNames(options);

  return (
    <Page
      title="Daily missions"
      description="What players can do every day and every week. Changes wait for the next publication, and players see them after they open the game again."
    >
      {(["daily", "weekly"] as const).map((period) => (
        <Card key={period}>
          <CardHeader>
            <CardTitle>{PERIODS[period].title}</CardTitle>
            <CardDescription>{PERIODS[period].description}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mission</TableHead>
                    <TableHead>Reward</TableHead>
                    <TableHead>When</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {missions
                    .filter((mission) => mission.period === period)
                    .map((mission) => (
                      <TableRow key={mission.code}>
                        <TableCell className="whitespace-normal">
                          <span className="font-medium">
                            {textOf(mission, mission.goal.count)
                              .replace(TODAYS_GROUP, "today’s album")
                              .replace(TODAYS_SONG, "today’s song")}
                          </span>
                          <span className="block text-muted-foreground">
                            {mission.title.english}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="inline-block first-letter:uppercase">
                            {describePrize(mission.reward, names)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={USES[mission.use].variant}>
                            {USES[mission.use].label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setOpen({ period, mission, saved: mission })}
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
            <Button
              variant="outline"
              onClick={() => {
                const [first] = GOAL_KINDS[period];
                if (first === undefined) return;
                setOpen({
                  period,
                  mission: {
                    goal: first.goal,
                    reward: { kind: "currency", currency: "rhythm_point", quantity: 1_000 },
                    ...suggestFor(first.goal, period, options),
                  },
                });
              }}
            >
              New mission
            </Button>
          </CardFooter>
        </Card>
      ))}
      <PoolForm key={JSON.stringify(draft.missionPool)} saved={draft.missionPool} />
      {open !== undefined && (
        <OpenMission
          key={`${open.period} ${open.saved?.code}`}
          open={open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Page>
  );
}

function OpenMission({
  open: { period, mission, saved },
  onClose,
}: {
  open: Open;
  onClose: () => void;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const [use, setUse] = useState<Use>(saved?.use ?? "always");
  const save = useChange({
    change: async (design: RegularMissionDesign) =>
      saved === undefined
        ? $createMission({ data: design })
        : $changeMission({ data: { code: saved.code, design } }),
    onSuccess: (result) => {
      if (report(result, "Saved to the draft.")) onClose();
    },
  });
  const remove = useChange({
    change: (code: number) => $deleteMission({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) onClose();
    },
  });

  return (
    <MissionDialog
      mission={mission}
      place={period}
      options={options}
      title={saved === undefined ? `New ${period} mission` : `Change a ${period} mission`}
      onSave={(changed) => {
        const design = designOf(changed, period, use);
        if (design !== undefined) save.mutate(design);
      }}
      onClose={onClose}
    >
      <Choice
        label="When it is there"
        value={use}
        choices={[
          { value: "always", label: period === "daily" ? "Every day" : "Every week" },
          { value: "pool", label: "When the server picks it from the pool" },
          { value: "never", label: "Not in the game" },
        ]}
        onChange={setUse}
      />
      {saved?.canDelete && (
        <ConfirmButton
          label="Delete mission"
          title="Delete this mission?"
          description="Players never had it. This cannot be undone."
          isPending={remove.isPending}
          onConfirm={() => remove.mutate(saved.code)}
        />
      )}
    </MissionDialog>
  );
}

/** The key of this form changes with what is saved, so it always starts from there. */
function PoolForm({ saved }: { saved: MissionPool }) {
  const [pool, setPool] = useState(saved);
  const save = useChange({
    change: (data: MissionPool) => $saveMissionPool({ data }),
    onSuccess: () => toast.success("Saved to the draft."),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pool</CardTitle>
        <CardDescription>
          The server picks this many missions from the pool, the same for everyone. All of them take
          turns. Changes start with the next day or week.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(pool);
        }}
      >
        <CardContent>
          <FieldGroup className="grid sm:grid-cols-2">
            <NumberField
              label="Each day"
              unit="daily missions"
              max={20}
              value={pool.daily}
              onChange={(value) => setPool((current) => ({ ...current, daily: value }))}
            />
            <NumberField
              label="Each week"
              unit="weekly missions"
              max={20}
              value={pool.weekly}
              onChange={(value) => setPool((current) => ({ ...current, weekly: value }))}
            />
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending}>
            Save to draft
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
