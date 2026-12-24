import { ActivityTable } from "@/components/activity-table";
import { Page } from "@/components/page";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { activityQuery } from "@/lib/queries/players";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/activity")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([queryClient.infiniteQuery(activityQuery()), queryClient.query(prizeOptionsQuery)]),
  component: () => (
    <Page title="Activity">
      <ActivityTable empty="Nothing has happened yet." />
    </Page>
  ),
});
