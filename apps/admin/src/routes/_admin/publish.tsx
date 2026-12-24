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
import { describeWaiting } from "@/lib/describe";
import { formatTime, plural } from "@/lib/format";
import { $discardDraft, $publish, type FinishResult } from "@/lib/functions/content";
import { $putShopPictures } from "@/lib/functions/themes";
import { shopPictures } from "@/lib/pictures";
import { contentQuery, publicationsQuery, themesQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/publish")({
  loader: ({ context }) => context.queryClient.query(publicationsQuery),
  component: Publish,
});

const PROBLEMS = {
  draft_changed: "Someone changed the draft just now. Check it again.",
  theme_not_ready:
    "Players could not get the cards of a theme on the schedule. Nothing was published.",
} satisfies Record<Exclude<FinishResult, "done">, string>;

const report = (success: string) => (result: FinishResult) =>
  result === "done" ? toast.success(success) : toast.warning(PROBLEMS[result]);

function Publish() {
  const { draft, changes, canDiscard, waiting, newcomers, version } =
    useSuspenseQuery(contentQuery).data;
  const releases = useSuspenseQuery(themesQuery).data;
  const scheduled = releases.filter(({ id }) => draft.themes.some(({ release }) => release === id));
  const publications = useSuspenseQuery(publicationsQuery).data;
  const publish = useChange({
    change: async () => {
      for (const { id, pictures } of scheduled.filter((release) => release.needsShopPictures)) {
        const data = new FormData();
        data.set("release", `${id}`);
        for (const [name, picture] of Object.entries(await shopPictures(pictures))) {
          data.set(name, picture);
        }
        await $putShopPictures({ data });
      }
      return $publish({ data: { version } });
    },
    onSuccess: report("Published. Players get it the next time they open the game."),
  });
  const discard = useChange({
    change: () => $discardDraft({ data: { version } }),
    onSuccess: report("The schedule, the shop and song rewards are as in the live game again."),
  });
  const isPending = publish.isPending || discard.isPending;

  return (
    <Page title="Publish">
      {changes.length === 0 ? (
        <Empty className="flex-none border">
          <EmptyHeader>
            <EmptyTitle>Nothing to publish</EmptyTitle>
            <EmptyDescription>
              Everything you change waits here until you publish it.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{plural(changes.length, "change")} to publish</CardTitle>
            <CardDescription>
              Players get everything new the next time they open the game. Song rewards count right
              away.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ChangeList changes={changes} />
            {newcomers.length > 0 && (
              <p>
                Every player gets {newcomers.length === 1 ? "a card" : "cards"} in the mailbox,
                because an empty place would make their decks weaker:{" "}
                {Array.from(
                  Map.groupBy(newcomers, ({ name }) => name),
                  ([name, places]) => `${name} for ${places.map(({ group }) => group).join(", ")}`,
                ).join("; ")}
                .
              </p>
            )}
            <p className="text-muted-foreground">
              Cards that are published stay in the game, because players can own them.
            </p>
          </CardContent>
          <CardFooter className="gap-2">
            <Button disabled={isPending} onClick={() => publish.mutate(undefined)}>
              Publish
            </Button>
            {canDiscard && (
              <AlertDialog>
                <AlertDialogTrigger render={<Button variant="outline" disabled={isPending} />}>
                  Discard schedule, shop and rewards
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Discard these changes?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The schedule, the shop and song rewards go back to what is live, also for the
                      other admins. Themes, groups, artists and card edges stay as they are.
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
            )}
          </CardFooter>
        </Card>
      )}
      {waiting.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Not ready yet</CardTitle>
            <CardDescription>These stay out of the next publication.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {waiting.map((item) => {
                const { title, reason } = describeWaiting(item);
                return (
                  <li key={`${item.kind}:${title}`}>
                    <span className="font-medium">{title}</span>
                    <span className="block text-muted-foreground">{reason}</span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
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
