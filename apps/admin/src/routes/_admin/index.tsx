import { Button } from "@/components/ui/button";
import { $signOut } from "@/lib/functions/session";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/")({ component: Home });

function Home() {
  const { admin } = Route.useRouteContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => $signOut(),
    onSuccess: async () => {
      queryClient.clear();
      await router.navigate({ to: "/sign-in" });
    },
  });

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 p-6">
      <h1 className="text-2xl font-semibold">SSLO admin</h1>
      <p>Signed in as {admin.username}.</p>
      <Button variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        Sign out
      </Button>
    </main>
  );
}
