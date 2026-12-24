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
import { formOf } from "@/lib/forms";
import { $discardDraft, $publish } from "@/lib/functions/content";
import { $putPassShopPicture } from "@/lib/functions/passes";
import { $putShopPictures } from "@/lib/functions/themes";
import { passShopPicture, shopPictures } from "@/lib/pictures";
import { contentQuery, eventsQuery, publicationsQuery, themesQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { ChangeResult } from "@/lib/server/forms.server";
import { isRunOf } from "@sslo/content/events";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/publish")({
  loader: ({ context }) => context.queryClient.query(publicationsQuery),
  component: Publish,
});

/** Nothing went wrong when the draft was not ready, so this only warns. */
const announce = (success: string) => (result: ChangeResult) =>
  result === "saved" ? toast.success(success) : toast.warning(REFUSALS[result]);

function Publish() {
  const { draft, changes, canDiscard, waiting, newcomers, version } =
    useSuspenseQuery(contentQuery).data;
  const releases = useSuspenseQuery(themesQuery).data;
  const events = useSuspenseQuery(eventsQuery).data;
  const publications = useSuspenseQuery(publicationsQuery).data;
  const publish = useChange({
    change: async () => {
      const withoutPictures = releases.filter(
        ({ id, needsShopPictures }) =>
          needsShopPictures && draft.themes.some(({ release }) => release === id),
      );
      for (const { id, pictures } of withoutPictures)
        await $putShopPictures({
          data: formOf({ release: `${id}`, ...(await shopPictures(pictures)) }),
        });
      for (const event of events)
        if (
          event.kind === "star_pass" &&
          event.shopPictureFrom !== null &&
          draft.events.some((run) => isRunOf(run, event))
        )
          await $putPassShopPicture({
            data: formOf({
              code: `${event.code}`,
              picture: await passShopPicture(event.shopPictureFrom),
            }),
          });
      return $publish({ data: { version } });
    },
    onSuccess: announce("Published. Players get it the next time they open the game."),
  });
  const discard = useChange({
    change: () => $discardDraft({ data: { version } }),
    onSuccess: announce(
      "The schedules, the shop, song rewards and the pool of missions are as in the live game again.",
    ),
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
            <Button disabled={isPending} onClick={() => publish.mutate()}>
              Publish
            </Button>
            {canDiscard && (
              <AlertDialog>
                <AlertDialogTrigger render={<Button variant="outline" disabled={isPending} />}>
                  Discard schedules, shop and rewards
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Discard these changes?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The schedules of themes and events, the shop and song rewards go back to what
                      is live, also for the other admins. Themes, groups, artists, card edges and
                      the events themselves stay as they are.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep them</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={() => discard.mutate()}>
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
