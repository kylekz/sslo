import { EventForm } from "@/components/event-form";
import { Page } from "@/components/page";
import { useChange } from "@/hooks/use-change";
import { $createEvent } from "@/lib/functions/events";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/events/collecting/new")({
  loader: ({ context: { queryClient } }) => queryClient.query(prizeOptionsQuery),
  component: NewEvent,
});

function NewEvent() {
  const navigate = Route.useNavigate();
  const create = useChange({
    change: (data: FormData) => $createEvent({ data }),
    onSuccess: () => {
      toast.success("Made. Run it to put it on the schedule.");
      void navigate({ to: "/events" });
    },
  });

  return (
    <Page
      title="New event"
      description="It starts with the boxes and prices of the original game. Nobody sees it until it is on the schedule and published."
    >
      <EventForm
        submitLabel="Create"
        isPending={create.isPending}
        onSubmit={(form) => create.mutate(form)}
      />
    </Page>
  );
}
