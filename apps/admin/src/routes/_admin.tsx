import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { contentQuery, eventsQuery, gameQuery, themesQuery } from "@/lib/queries/content";
import { adminQuery } from "@/lib/queries/session";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/** Every page below this one needs an admin. The server functions check again by themselves. */
export const Route = createFileRoute("/_admin")({
  beforeLoad: async ({ context }) => {
    const admin = await context.queryClient.query(adminQuery);
    if (admin === null) throw redirect({ to: "/sign-in" });
    return { admin };
  },
  loader: ({ context: { queryClient } }) =>
    Promise.all([
      queryClient.query(gameQuery),
      queryClient.query(themesQuery),
      queryClient.query(eventsQuery),
      queryClient.query(contentQuery),
    ]),
  component: Layout,
});

function Layout() {
  const { admin } = Route.useRouteContext();
  return (
    <SidebarProvider>
      <AppSidebar username={admin.username} />
      <SidebarInset className="min-w-0 text-xs/relaxed">
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  );
}
