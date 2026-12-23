import { adminQuery } from "@/lib/queries/session";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/** Every page below this one needs an admin. The server functions check again by themselves. */
export const Route = createFileRoute("/_admin")({
  beforeLoad: async ({ context }) => {
    const admin = await context.queryClient.query(adminQuery);
    if (admin === null) throw redirect({ to: "/sign-in" });
    return { admin };
  },
  component: Outlet,
});
