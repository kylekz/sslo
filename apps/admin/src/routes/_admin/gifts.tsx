import { ActivityTable } from "@/components/activity-table";
import { GiftForm } from "@/components/gift-form";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useChange } from "@/hooks/use-change";
import { describeItems, prizeNames } from "@/lib/describe";
import { plural } from "@/lib/format";
import { $sendGiftToEveryone } from "@/lib/functions/players";
import { prizeOptionsQuery } from "@/lib/queries/content";
import { activityQuery, playerCountQuery } from "@/lib/queries/players";
import type { GiftRequest } from "@/lib/server/gifts.server";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

const SENT = { kind: "gift_sent" } as const;

export const Route = createFileRoute("/_admin/gifts")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([
      queryClient.query(playerCountQuery),
      queryClient.query(prizeOptionsQuery),
      queryClient.infiniteQuery(activityQuery(SENT)),
    ]),
  component: Gifts,
});

function Gifts() {
  const count = useSuspenseQuery(playerCountQuery).data;
  const [gift, setGift] = useState<GiftRequest>();
  /** A new number empties the form and gives the next gift its own ID. */
  const [formNumber, setFormNumber] = useState(0);
  const send = useChange({
    change: (data: GiftRequest) => $sendGiftToEveryone({ data: { players: count, gift: data } }),
    onSuccess: (result) => {
      setGift(undefined);
      if (result === "sent") {
        toast.success("Sent. It is in every player's mailbox.");
        setFormNumber((number) => number + 1);
      } else {
        toast.warning("The number of players just changed, so nothing was sent. Try again.");
      }
    },
  });

  return (
    <Page title="Gifts">
      <Card>
        <CardHeader>
          <CardTitle>Send a gift to everyone</CardTitle>
          <CardDescription>
            It goes to {plural(count, "player")} at once, without publishing. For a single player,
            use their page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GiftForm
            key={formNumber}
            submitLabel="Check gift"
            isPending={send.isPending}
            onSubmit={setGift}
          />
        </CardContent>
      </Card>
      <h2 className="pt-2 text-sm font-medium">Sent before</h2>
      <ActivityTable filter={SENT} empty="No gifts have been sent." />
      {gift && (
        <Confirmation
          gift={gift}
          players={count}
          isPending={send.isPending}
          onCancel={() => setGift(undefined)}
          onConfirm={() => send.mutate(gift)}
        />
      )}
    </Page>
  );
}

/** Nobody can take a gift back, so this asks for the number of players instead of a simple yes. */
function Confirmation({
  gift,
  players,
  isPending,
  onCancel,
  onConfirm,
}: {
  gift: GiftRequest;
  players: number;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const names = prizeNames(useSuspenseQuery(prizeOptionsQuery).data);

  return (
    <AlertDialog open onOpenChange={(isOpen) => !isOpen && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Send this to all {plural(players, "player")}?</AlertDialogTitle>
          <AlertDialogDescription>
            Each player gets {describeItems(gift.items, names)} with the title “{gift.subject}”. It
            cannot be taken back.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm();
          }}
        >
          <Field>
            <FieldLabel htmlFor={id}>Type {players} to go on</FieldLabel>
            <Input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button type="submit" disabled={typed.trim() !== `${players}` || isPending}>
              Send
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
