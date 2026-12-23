import { ActivityTable } from "@/components/activity-table";
import { Page } from "@/components/page";
import { activityQuery } from "@/lib/queries/players";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/activity")({
  loader: ({ context }) => context.queryClient.infiniteQuery(activityQuery()),
  component: () => (
    <Page title="Activity">
      <ActivityTable empty="Nothing has happened yet." />
    </Page>
  ),
});
