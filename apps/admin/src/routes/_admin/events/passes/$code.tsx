import { ConfirmButton } from "@/components/confirm-button";
import { Page } from "@/components/page";
import { StarPassForm } from "@/components/star-pass-form";
import { Button } from "@/components/ui/button";
import { useChange } from "@/hooks/use-change";
import { $changeStarPass, $deleteStarPass } from "@/lib/functions/passes";
import { numberParam } from "@/lib/number-param";
import { eventsQuery, missionOptionsQuery, starPassQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { StarPassDesign } from "@/lib/server/starPassLibrary.server";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/events/passes/$code")({
  params: {
    parse: ({ code }) => ({ code: numberParam(code) }),
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([
      queryClient.query(starPassQuery(code)),
      queryClient.query(missionOptionsQuery),
      queryClient.query(eventsQuery),
    ]),
  notFoundComponent: () => (
    <Page title="Events">
      <p>There is no star pass with this number.</p>
    </Page>
  ),
  component: StarPassPage,
});

function StarPassPage() {
  const { code } = Route.useParams();
  const { canDelete, ...pass } = useSuspenseQuery(starPassQuery(code)).data;
  const navigate = Route.useNavigate();
  const change = useChange({
    change: (design: StarPassDesign) => $changeStarPass({ data: { code, design } }),
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const remove = useChange({
    change: () => $deleteStarPass({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title={pass.name.english}
      description="Changes wait for the next publication. What players have done so far still counts."
      actions={
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/events/passes/new" search={{ from: code }} />}
        >
          New star pass from this one
        </Button>
      }
    >
      <StarPassForm
        // Saving gives new missions their numbers, which the form has to know before it saves again
        key={JSON.stringify(pass)}
        pass={pass}
        submitLabel="Save"
        isPending={change.isPending}
        onSubmit={(design) => change.mutate(design)}
      >
        {canDelete && (
          <ConfirmButton
            label="Delete star pass"
            title={`Delete ${pass.name.english}?`}
            description="Its levels and missions are deleted too. This cannot be undone."
            isPending={remove.isPending}
            onConfirm={() => remove.mutate()}
          />
        )}
      </StarPassForm>
    </Page>
  );
}
