import { ChangeList } from "@/components/change-list";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { useChange } from "@/hooks/use-change";
import { formatTime, plural } from "@/lib/format";
import { $discardDraft, $publish, type FinishResult } from "@/lib/functions/content";
import { contentQuery, publicationsQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/publish")({
  loader: ({ context }) => context.queryClient.query(publicationsQuery),
  component: Publish,
});

const report = (success: string) => (result: FinishResult) =>
  result === "done"
    ? toast.success(success)
    : toast.warning("Someone changed the draft just now. Check it again.");

function Publish() {
  const { changes, version } = useSuspenseQuery(contentQuery).data;
  const publications = useSuspenseQuery(publicationsQuery).data;
  const publish = useChange({
    change: () => $publish({ data: { version } }),
    onSuccess: report("Published. Players get it the next time they open the game."),
  });
  const discard = useChange({
    change: () => $discardDraft({ data: { version } }),
    onSuccess: report("The draft is the same as the live game again."),
  });
  const isPending = publish.isPending || discard.isPending;

  return (
    <Page title="Publish">
      {changes.length === 0 ? (
        <Empty className="flex-none border">
          <EmptyHeader>
            <EmptyTitle>Nothing to publish</EmptyTitle>
            <EmptyDescription>
              Changes to the schedule, the shop and song rewards wait here until you publish them.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{plural(changes.length, "change")} to publish</CardTitle>
            <CardDescription>
              Players get new prices and packs the next time they open the game. Song rewards count
              right away.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChangeList changes={changes} />
          </CardContent>
          <CardFooter className="gap-2">
            <Button disabled={isPending} onClick={() => publish.mutate(undefined)}>
              Publish
            </Button>
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="outline" disabled={isPending} />}>
                Discard changes
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Discard {plural(changes.length, "change")}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The draft goes back to what is live, also for the other admins. The activity
                    page keeps a list of what was discarded.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep them</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => discard.mutate(undefined)}
                  >
                    Discard
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardFooter>
        </Card>
      )}
      {publications.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Published before</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {publications.map((publication) => (
              <section key={publication.id} className="grid gap-2 sm:grid-cols-3">
                <h2 className="text-muted-foreground">
                  {formatTime(publication.publishedAt)}
                  <span className="block">by {publication.publishedBy ?? "a former admin"}</span>
                </h2>
                <div className="sm:col-span-2">
                  <ChangeList changes={publication.changes} />
                </div>
              </section>
            ))}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
