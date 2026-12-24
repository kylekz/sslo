import { ConfirmButton } from "@/components/confirm-button";
import { MissionEventForm } from "@/components/mission-event-form";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useChange } from "@/hooks/use-change";
import { $changeMissionEvent, $deleteMissionEvent } from "@/lib/functions/missions";
import { numberParam } from "@/lib/number-param";
import { missionEventQuery, missionOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { MissionEventDesign } from "@/lib/server/missionEventLibrary.server";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/events/missions/$code")({
  params: {
    parse: ({ code }) => ({ code: numberParam(code) }),
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([
      queryClient.query(missionEventQuery(code)),
      queryClient.query(missionOptionsQuery),
    ]),
  notFoundComponent: () => (
    <Page title="Events">
      <p>There is no event with this number.</p>
    </Page>
  ),
  component: EventPage,
});

function EventPage() {
  const { code } = Route.useParams();
  const { canDelete, ...event } = useSuspenseQuery(missionEventQuery(code)).data;
  const navigate = Route.useNavigate();
  const change = useChange({
    change: (design: MissionEventDesign) => $changeMissionEvent({ data: { code, design } }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteMissionEvent({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title={event.name.english}
      description="Changes wait for the next publication. What players have done so far still counts."
      actions={
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/events/missions/new" search={{ from: code }} />}
        >
          New event from this one
        </Button>
      }
    >
      <MissionEventForm
        // Saving gives new missions their numbers, which the form has to know before it saves again
        key={JSON.stringify(event)}
        event={event}
        submitLabel="Save"
        isPending={change.isPending}
        onSubmit={(design) => change.mutate(design)}
      >
        {canDelete && (
          <ConfirmButton
            label="Delete event"
            title={`Delete ${event.name.english}?`}
            description="Its missions and texts are deleted too. This cannot be undone."
            isPending={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        )}
      </MissionEventForm>
    </Page>
  );
}
