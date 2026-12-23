import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { $signIn, type SignInResult } from "@/lib/functions/session";
import { adminQuery } from "@/lib/queries/session";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async ({ context }) => {
    if (await context.queryClient.query(adminQuery)) throw redirect({ to: "/" });
  },
  component: SignIn,
});

const MESSAGES = {
  wrong_credentials: "The ID or the password is wrong.",
  not_an_admin: "This account cannot use the admin panel.",
  too_many_attempts: "Too many attempts. Try again in 15 minutes.",
} satisfies Record<Exclude<SignInResult, "signed_in">, string>;

function SignIn() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const signIn = useMutation({
    mutationFn: (data: FormData) => $signIn({ data }),
    onSuccess: async (result) => {
      if (result !== "signed_in") return;
      await queryClient.invalidateQueries(adminQuery);
      await router.navigate({ to: "/" });
    },
  });

  const failure = signIn.isError
    ? "The server did not answer. Try again."
    : signIn.data !== undefined && signIn.data !== "signed_in"
      ? MESSAGES[signIn.data]
      : undefined;

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1>SSLO admin</h1>
          </CardTitle>
          <CardDescription>Sign in with your game ID.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              signIn.mutate(new FormData(event.currentTarget));
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="username">ID</FieldLabel>
                <Input id="username" name="username" autoComplete="username" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field>
              {failure && <FieldError>{failure}</FieldError>}
              <Button type="submit" disabled={signIn.isPending}>
                {signIn.isPending && <Spinner />}
                Sign in
              </Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
