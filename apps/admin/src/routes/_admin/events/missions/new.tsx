import { MissionEventForm } from "@/components/mission-event-form";
import { Page } from "@/components/page";
import { useChange } from "@/hooks/use-change";
import { $createMissionEvent } from "@/lib/functions/missions";
import { missionEventQuery, missionOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { MissionEventDesign } from "@/lib/server/missionEventLibrary.server";
import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

const Search = Schema.Struct({
  /** The event to start from. */
  from: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 ** 31 }))),
});

export const Route = createFileRoute("/_admin/events/missions/new")({
  validateSearch: Schema.toStandardSchemaV1(Search),
  loaderDeps: ({ search: { from } }) => ({ from }),
  loader: async ({ context: { queryClient }, deps: { from } }) => {
    await queryClient.query(missionOptionsQuery);
    return from === undefined ? undefined : queryClient.query(missionEventQuery(from));
  },
  notFoundComponent: () => (
    <Page title="New event">
      <p>There is no event with this number.</p>
    </Page>
  ),
  component: NewEvent,
});

function NewEvent() {
  const example = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const create = useChange({
    change: (data: MissionEventDesign) => $createMissionEvent({ data }),
    onSuccess: (result) => {
      if (report(result, "Made. Run it to put it on the schedule."))
        void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title="New event"
      description={
        example === undefined
          ? "Nobody sees it until it is on the schedule and published."
          : `It starts as a copy of ${example.name.english}, which stays as it is.`
      }
    >
      <MissionEventForm
        event={example}
        submitLabel="Create"
        isPending={create.isPending}
        onSubmit={(design) => create.mutate(design)}
      />
    </Page>
  );
}
