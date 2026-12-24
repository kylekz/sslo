import { CalendarForm } from "@/components/calendar-form";
import { Page } from "@/components/page";
import { useChange } from "@/hooks/use-change";
import { $createCalendar } from "@/lib/functions/calendars";
import { calendarQuery, missionOptionsQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { CalendarDesign } from "@/lib/server/calendarLibrary.server";
import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

const Search = Schema.Struct({
  /** The calendar to start from. */
  from: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 ** 31 }))),
});

export const Route = createFileRoute("/_admin/events/calendars/new")({
  validateSearch: Schema.toStandardSchemaV1(Search),
  loaderDeps: ({ search: { from } }) => ({ from }),
  loader: async ({ context: { queryClient }, deps: { from } }) => {
    await queryClient.query(missionOptionsQuery);
    return from === undefined ? undefined : queryClient.query(calendarQuery(from));
  },
  notFoundComponent: () => (
    <Page title="New calendar">
      <p>There is no calendar with this number.</p>
    </Page>
  ),
  component: NewCalendar,
});

function NewCalendar() {
  const example = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const create = useChange({
    change: (data: CalendarDesign) => $createCalendar({ data }),
    onSuccess: (result) => {
      if (report(result, "Made. Run it to put it on the schedule."))
        void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title="New calendar"
      description={
        example === undefined
          ? "Nobody sees it until it is on the schedule and published."
          : `It starts as a copy of ${example.name.english}, which stays as it is.`
      }
    >
      <CalendarForm
        calendar={example}
        submitLabel="Create"
        isPending={create.isPending}
        onSubmit={(design) => create.mutate(design)}
      />
    </Page>
  );
}
