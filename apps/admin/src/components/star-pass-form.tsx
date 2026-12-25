import { NumberField } from "@/components/number-field";
import { PassLevels } from "@/components/pass-levels";
import { PassMissions } from "@/components/pass-missions";
import { TextFields } from "@/components/text-fields";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldError, FieldGroup } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UploadedPicture } from "@/components/uploaded-picture";
import { formatNumber } from "@/lib/format";
import { newContents, weeksOf } from "@/lib/passes";
import { missionOptionsQuery } from "@/lib/queries/content";
import type { StarPassDesign } from "@/lib/server/starPassLibrary.server";
import { PERIOD } from "@sslo/content/events";
import {
  allPoints,
  daysToFinish,
  MOST_POINTS,
  MOST_WEEKS,
  pointsForAll,
  PREMIUM_LEVEL,
} from "@sslo/content/passes";
import type { EventText } from "@sslo/content/texts";
import { useSuspenseQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

/** Pictures can still be missing in a new pass. */
type Draft = Omit<StarPassDesign, "banner" | "preview"> & {
  readonly banner: string | null;
  readonly preview: string | null;
};

const text = (english: string): EventText => ({ english, korean: null });

const NEW_PASS = {
  name: text(""),
  help: text(
    [
      `Event Period : ${PERIOD}`,
      "",
      "※ Clear missions to get points. Points raise your Tier, and each Tier has rewards.",
      "※ The Premium Pass opens one more reward for each Tier.",
      // The game cuts lines of more than about 85 characters at both ends
      "※ Rewards of Tiers you reached go to your inbox",
      "if you do not take them before the event ends.",
    ].join("\n"),
  ),
  banner: null,
  preview: null,
  shopPicture: null,
  levelPrice: 100,
  premiumPrice: 1_000,
} satisfies Omit<Draft, "levels" | "daily" | "weekly">;

/** What the game still needs, or undefined if the pass is complete. */
const missingIn = ({ banner, preview, levels, daily, weekly }: Draft): string | undefined => {
  if (banner === null || preview === null) return "Add a banner and a picture of the best reward.";
  if (daily.every((missions) => missions.length === 0))
    return "Add a daily mission. The game cannot show a pass without any.";
  if (weekly.some((missions) => missions.length === 0)) return "Every week needs a mission.";
  if (allPoints(levels) > MOST_POINTS)
    return `The levels need more than ${formatNumber(MOST_POINTS)} points in total, which the game cannot count.`;
  return undefined;
};

/** Everything about a star pass but its dates. */
export function StarPassForm({
  pass,
  submitLabel,
  isPending,
  onSubmit,
  children,
}: {
  /** The pass to change, or to start a new one from. */
  pass?: StarPassDesign;
  submitLabel: string;
  isPending: boolean;
  onSubmit: (design: StarPassDesign) => void;
  /** More buttons next to the one that submits. */
  children?: ReactNode;
}) {
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const [draft, setDraft] = useState<Draft>(() => pass ?? { ...NEW_PASS, ...newContents(options) });
  const change = (changed: Partial<Draft>) => setDraft((current) => ({ ...current, ...changed }));
  const missing = missingIn(draft);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(submitted) => {
        submitted.preventDefault();
        const { banner, preview } = draft;
        if (missing === undefined && banner !== null && preview !== null)
          onSubmit({ ...draft, banner, preview });
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Texts</CardTitle>
          <CardDescription>
            Players in Korean see the English text where the Korean one is empty. Write {PERIOD}{" "}
            where the dates go. They come from the schedule.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <TextFields
              label="Name"
              maxLength={60}
              text={draft.name}
              onChange={(name) => change({ name })}
            />
            <TextFields
              label="Help"
              maxLength={800}
              isLong
              text={draft.help}
              onChange={(help) => change({ help })}
            />
          </FieldGroup>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Pictures</CardTitle>
          <CardDescription>Click one to replace it.</CardDescription>
        </CardHeader>
        <CardContent className="grid items-start gap-4 sm:grid-cols-[2fr_1fr_1fr]">
          <UploadedPicture
            label="Banner"
            hint="In the list of events, 1136 × 260"
            className="aspect-[1136/260]"
            kind="eventBanner"
            isLocalized
            path={draft.banner}
            onUpload={(banner) => change({ banner })}
          />
          <UploadedPicture
            label="Best reward"
            hint="Next to the levels, 190 × 201. Mostly the reward of the last one, with its name"
            className="aspect-[190/201]"
            kind="passPreview"
            isLocalized
            path={draft.preview}
            // The one in the shop is drawn from it
            onUpload={(preview) => change({ preview, shopPicture: null })}
          />
          <UploadedPicture
            label="In the shop"
            hint="For the premium pass, 230 × 200. Without one, the panel draws it from the best reward"
            className="aspect-[230/200]"
            kind="shopPack"
            path={draft.shopPicture}
            onUpload={(shopPicture) => change({ shopPicture })}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Prices</CardTitle>
          <CardDescription>
            The premium pass is in the shop while the pass is on, and takes players to level{" "}
            {Math.min(PREMIUM_LEVEL, draft.levels.length)} at once.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Premium pass"
            unit="diamonds"
            min={1}
            max={100_000}
            value={draft.premiumPrice}
            onChange={(premiumPrice) => change({ premiumPrice })}
          />
          <NumberField
            label="One level"
            unit="diamonds"
            min={1}
            max={10_000}
            value={draft.levelPrice}
            onChange={(levelPrice) => change({ levelPrice })}
          />
        </CardContent>
      </Card>
      <PassLevels levels={draft.levels} onChange={(levels) => change({ levels })} />
      <PassMissions daily={draft.daily} weekly={draft.weekly} onChange={change} />
      <PassPoints pass={draft} />
      <Card>
        <CardFooter className="flex-wrap gap-2">
          <Button type="submit" disabled={isPending || missing !== undefined}>
            {submitLabel}
          </Button>
          {children}
          {missing !== undefined && <span className="text-muted-foreground">{missing}</span>}
        </CardFooter>
      </Card>
    </form>
  );
}

/** Compares what missions give with what the levels need. */
function PassPoints({ pass }: { pass: Pick<Draft, "levels" | "daily" | "weekly"> }) {
  const days = daysToFinish(pass);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Points</CardTitle>
        <CardDescription>
          Level {pass.levels.length} needs {formatNumber(pointsForAll(pass.levels))} points. This is
          what players have if they finish every mission.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>After week</TableHead>
                <TableHead>Points</TableHead>
                <TableHead>Level</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {weeksOf(pass).map(({ week, points, level }) => (
                <TableRow key={week}>
                  <TableCell>{week}</TableCell>
                  <TableCell>{formatNumber(points)}</TableCell>
                  <TableCell>{level}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {days === undefined ? (
          <FieldError>
            Even in {MOST_WEEKS} weeks, nobody gets to the last level without buying some. Add
            missions, or ask for fewer points.
          </FieldError>
        ) : (
          <p className="text-muted-foreground">
            That takes {days} days at most, so run it for at least as long.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
