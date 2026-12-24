import { Page } from "@/components/page";
import { StarPassForm } from "@/components/star-pass-form";
import { useChange } from "@/hooks/use-change";
import { $createStarPass } from "@/lib/functions/passes";
import { eventsQuery, missionOptionsQuery, starPassQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { StarPassDesign } from "@/lib/server/starPassLibrary.server";
import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";

const Search = Schema.Struct({
  /** The pass to start from. */
  from: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 2 ** 31 }))),
});

export const Route = createFileRoute("/_admin/events/passes/new")({
  validateSearch: Schema.toStandardSchemaV1(Search),
  loaderDeps: ({ search: { from } }) => ({ from }),
  loader: async ({ context: { queryClient }, deps: { from } }) => {
    await Promise.all([queryClient.query(missionOptionsQuery), queryClient.query(eventsQuery)]);
    return from === undefined ? undefined : queryClient.query(starPassQuery(from));
  },
  notFoundComponent: () => (
    <Page title="New star pass">
      <p>There is no star pass with this number.</p>
    </Page>
  ),
  component: NewStarPass,
});

function NewStarPass() {
  const example = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const create = useChange({
    change: (data: StarPassDesign) => $createStarPass({ data }),
    onSuccess: (result) => {
      if (report(result, "Made. Run it to put it on the schedule."))
        void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title="New star pass"
      description={
        example === undefined
          ? "Nobody sees it until it is on the schedule and published."
          : `It starts as a copy of ${example.name.english}, which stays as it is.`
      }
    >
      <StarPassForm
        pass={example}
        submitLabel="Create"
        isPending={create.isPending}
        onSubmit={(design) => create.mutate(design)}
      />
    </Page>
  );
}
