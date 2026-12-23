import { NumberField } from "@/components/number-field";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { useChange } from "@/hooks/use-change";
import { plural } from "@/lib/format";
import { $saveSongRewards } from "@/lib/functions/content";
import { contentQuery } from "@/lib/queries/content";
import type { FeaturedPacks, SongRewards } from "@sslo/content/GameContent";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/rewards")({ component: Rewards });

function Rewards() {
  const { draft } = useSuspenseQuery(contentQuery).data;
  return (
    <Page title="Song rewards">
      <RewardForm
        key={JSON.stringify(draft.songRewards)}
        saved={draft.songRewards}
        packs={draft.featuredPacks}
      />
    </Page>
  );
}

/** Tells what the numbers mean for someone who plays every day. */
const explain = ({ diamonds, songsPerDay }: SongRewards, { priceOfTen }: FeaturedPacks): string => {
  const perDay = diamonds * songsPerDay;
  if (Number.isNaN(perDay)) return "";
  if (perDay === 0) return "Songs pay no diamonds.";
  return `A player who clears ${plural(songsPerDay, "song")} earns ${plural(perDay, "diamond")} a day. A limited pack of 10 costs ${priceOfTen}, so it takes ${plural(Math.ceil(priceOfTen / perDay), "day")}.`;
};

/** The key of this form changes with what is saved, so it always starts from there. */
function RewardForm({ saved, packs }: { saved: SongRewards; packs: FeaturedPacks }) {
  const [values, setValues] = useState(saved);
  const save = useChange({
    change: (data: SongRewards) => $saveSongRewards({ data }),
    onSuccess: () => toast.success("Saved to the draft."),
  });
  const field = (name: keyof SongRewards) => ({
    value: values[name],
    onChange: (value: number) => setValues((current) => ({ ...current, [name]: value })),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Diamonds for playing</CardTitle>
        <CardDescription>
          They add up in one message in the player’s mailbox, because the game’s result screen can
          only show rhythm points. A new day starts at midnight in Korea.
        </CardDescription>
      </CardHeader>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(values);
        }}
      >
        <CardContent className="flex flex-col gap-4">
          <FieldGroup className="grid sm:grid-cols-3">
            <NumberField
              label="Each cleared song"
              unit="diamonds"
              max={1_000}
              {...field("diamonds")}
            />
            <NumberField
              label="Songs that pay"
              unit="a day"
              max={1_000}
              {...field("songsPerDay")}
            />
            <NumberField
              label="First three stars"
              unit="diamonds"
              description="Once for each song and difficulty."
              max={1_000}
              {...field("threeStarBonus")}
            />
          </FieldGroup>
          <p className="text-muted-foreground">{explain(values, packs)}</p>
        </CardContent>
        <CardFooter>
          <Button type="submit" disabled={save.isPending}>
            Save to draft
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
