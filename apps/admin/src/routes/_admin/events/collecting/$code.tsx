import { ConfirmButton } from "@/components/confirm-button";
import { EventForm } from "@/components/event-form";
import { Page } from "@/components/page";
import { useChange } from "@/hooks/use-change";
import { $changeEvent, $deleteEvent } from "@/lib/functions/events";
import { numberParam } from "@/lib/number-param";
import { eventQuery, prizeOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/events/collecting/$code")({
  params: {
    parse: ({ code }) => ({ code: numberParam(code) }),
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([queryClient.query(eventQuery(code)), queryClient.query(prizeOptionsQuery)]),
  notFoundComponent: () => (
    <Page title="Events">
      <p>There is no event with this number.</p>
    </Page>
  ),
  component: EventPage,
});

function EventPage() {
  const { code } = Route.useParams();
  const event = useSuspenseQuery(eventQuery(code)).data;
  const navigate = Route.useNavigate();
  const change = useChange({
    change: (data: FormData) => {
      data.set("code", `${code}`);
      return $changeEvent({ data });
    },
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteEvent({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title={event.name.english}
      description="Changes wait for the next publication. Players who are in the game then have to restart it before they can open more boxes."
    >
      <EventForm
        key={code}
        event={event}
        submitLabel="Save"
        isPending={change.isPending}
        onSubmit={(form) => change.mutate(form)}
      >
        {event.canDelete && (
          <ConfirmButton
            label="Delete event"
            title={`Delete ${event.name.english}?`}
            description="Its boxes and texts are deleted too. This cannot be undone."
            isPending={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        )}
      </EventForm>
    </Page>
  );
}
