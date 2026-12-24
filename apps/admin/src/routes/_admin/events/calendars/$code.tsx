import { CalendarForm } from "@/components/calendar-form";
import { ConfirmButton } from "@/components/confirm-button";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useChange } from "@/hooks/use-change";
import { $changeCalendar, $deleteCalendar } from "@/lib/functions/calendars";
import { numberParam } from "@/lib/number-param";
import { calendarQuery, missionOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { CalendarDesign } from "@/lib/server/calendarLibrary.server";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/events/calendars/$code")({
  params: {
    parse: ({ code }) => ({ code: numberParam(code) }),
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([queryClient.query(calendarQuery(code)), queryClient.query(missionOptionsQuery)]),
  notFoundComponent: () => (
    <Page title="Events">
      <p>There is no calendar with this number.</p>
    </Page>
  ),
  component: CalendarPage,
});

function CalendarPage() {
  const { code } = Route.useParams();
  const { canDelete, ...calendar } = useSuspenseQuery(calendarQuery(code)).data;
  const navigate = Route.useNavigate();
  const change = useChange({
    change: (design: CalendarDesign) => $changeCalendar({ data: { code, design } }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteCalendar({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title={calendar.name.english}
      description="Changes wait for the next publication. Gifts that players took so far stay theirs."
      actions={
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/events/calendars/new" search={{ from: code }} />}
        >
          New calendar from this one
        </Button>
      }
    >
      <CalendarForm
        key={JSON.stringify(calendar)}
        calendar={calendar}
        submitLabel="Save"
        isPending={change.isPending}
        onSubmit={(design) => change.mutate(design)}
      >
        {canDelete && (
          <ConfirmButton
            label="Delete calendar"
            title={`Delete ${calendar.name.english}?`}
            description="Its days are deleted too. This cannot be undone."
            isPending={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        )}
      </CalendarForm>
    </Page>
  );
}
