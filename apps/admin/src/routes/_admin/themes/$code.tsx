import { ConfirmButton } from "@/components/confirm-button";
import { Page } from "@/components/page";
import { PictureInput } from "@/components/picture-input";
import { StatusBadge } from "@/components/status-badge";
import { ThemeForm } from "@/components/theme-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useChange } from "@/hooks/use-change";
import {
  $changeTheme,
  $deleteTheme,
  $putCard,
  $releaseTheme,
  $undoCards,
} from "@/lib/functions/themes";
import { cardPictures, prismPictures } from "@/lib/pictures";
import { edgesQuery, groupsQuery, themeQuery } from "@/lib/queries/content";
import { report } from "@/lib/refusals";
import type { ThemeDetails } from "@/lib/server/themeLibrary.server";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/_admin/themes/$code")({
  params: {
    parse: ({ code }) => {
      if (!/^\d{1,9}$/.test(code)) throw notFound();
      return { code: Number(code) };
    },
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([
      queryClient.query(themeQuery(code)),
      queryClient.query(edgesQuery),
      queryClient.query(groupsQuery),
    ]),
  notFoundComponent: () => (
    <Page title="Themes">
      <p>There is no theme with this number.</p>
    </Page>
  ),
  component: ThemePage,
});

const describeStatus = ({ status, isLimited, isWaiting }: ThemeDetails): string => {
  if (isWaiting)
    return "It is released, but has to wait until the group can come out. The publish page says what is missing.";
  switch (status) {
    case "live":
      return "Players can own these cards. Everything you change here waits for the next publication.";
    case "released":
      return isLimited
        ? "It comes with the next publication. Players get its cards while it is on the schedule."
        : "It comes with the next publication, and is in every card pack from then on.";
    case "draft":
      return "Only admins see this theme. Release it when its cards are ready.";
  }
};

function ThemePage() {
  const { code } = Route.useParams();
  const theme = useSuspenseQuery(themeQuery(code)).data;
  const navigate = Route.useNavigate();
  const change = useChange({
    change: (data: FormData) => {
      data.set("code", `${code}`);
      return $changeTheme({ data });
    },
    onSuccess: (result) => report(result, "Saved to the draft."),
  });
  const release = useChange({
    change: (isReleased: boolean) => $releaseTheme({ data: { code, isReleased } }),
    onSuccess: (result) => report(result),
  });
  const remove = useChange({
    change: () => $deleteTheme({ data: { code } }),
    onSuccess: (result) => {
      if (report(result)) void navigate({ to: "/themes" });
    },
  });
  const withCard = theme.members.filter(({ normal }) => normal !== null).length;

  return (
    <Page title={theme.name} description={describeStatus(theme)}>
      <Card>
        <CardHeader>
          <CardTitle>
            <Link
              to="/groups/$code"
              params={{ code: theme.group.code }}
              className="underline-offset-4 hover:underline"
            >
              {theme.group.name}
            </Link>
          </CardTitle>
          <CardDescription>{theme.isLimited ? "Limited theme" : "Regular theme"}</CardDescription>
          <CardAction>
            <StatusBadge status={theme.status} />
          </CardAction>
        </CardHeader>
        <CardContent>
          <ThemeForm
            key={`${theme.name}:${theme.edges}:${theme.group.code}`}
            theme={theme}
            submitLabel="Save"
            isPending={change.isPending}
            onSubmit={(form) => change.mutate(form)}
          >
            {theme.status !== "live" && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={release.isPending}
                  onClick={() => release.mutate(theme.status === "draft")}
                >
                  {theme.status === "draft" ? "Release with the next publication" : "Hold back"}
                </Button>
                <ConfirmButton
                  label="Delete theme"
                  title={`Delete ${theme.name}?`}
                  description="Its card pictures are deleted too. This cannot be undone."
                  isPending={remove.isPending}
                  onConfirm={() => remove.mutate(undefined)}
                />
              </>
            )}
          </ThemeForm>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cards</CardTitle>
          <CardDescription>
            {withCard} of {theme.members.length} members have a card. Click a picture to replace it.
            Photos are cropped to the shape of a card, 226 × 318.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {theme.members.map((member) => (
            <Member key={member.code} theme={code} member={member} />
          ))}
        </CardContent>
        <CardFooter className="text-muted-foreground">
          A prism card is a rarer and stronger version. A new photo gets one with rainbow light on
          it, unless you choose another picture for the prism card.
        </CardFooter>
      </Card>
    </Page>
  );
}

type MemberCards = ThemeDetails["members"][number];

type CardFiles = Awaited<ReturnType<typeof cardPictures>>;

const KINDS = { normal: "Normal", prism: "Prism" } as const;

function Member({ theme, member }: { theme: number; member: MemberCards }) {
  const undo = useChange({
    change: () => $undoCards({ data: { theme, member: member.code } }),
    onSuccess: (result) => report(result),
  });
  const isChanged = [member.normal, member.prism].some(
    (slot) => slot !== null && slot.state !== "live",
  );

  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-6 items-center justify-between gap-2">
        <h2 className="font-medium">{member.name}</h2>
        {isChanged && (
          <Button
            variant="ghost"
            size="sm"
            disabled={undo.isPending}
            onClick={() => undo.mutate(undefined)}
          >
            {member.normal?.state === "new" ? "Remove" : "Undo"}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(["normal", "prism"] as const).map((kind) => (
          <CardSlot key={kind} theme={theme} member={member} kind={kind} />
        ))}
      </div>
    </section>
  );
}

function CardSlot({
  theme,
  member,
  kind,
}: {
  theme: number;
  member: MemberCards;
  kind: keyof typeof KINDS;
}) {
  const slot = member[kind];
  const upload = useChange({
    change: async (file: File) => {
      const data = new FormData();
      data.set("theme", `${theme}`);
      data.set("member", `${member.code}`);
      const put = (card: "normal" | "prism", { small, large }: CardFiles) => {
        data.set(`${card}[small]`, small);
        data.set(`${card}[large]`, large);
      };
      put(kind, await cardPictures(file));
      // A new photo also makes a new prism card
      if (kind === "normal") put("prism", await prismPictures(file));
      return $putCard({ data });
    },
    onSuccess: (result) => report(result),
  });

  return (
    <div className="flex flex-col gap-1">
      <PictureInput
        label={`${KINDS[kind]} card of ${member.name}`}
        picture={slot?.picture ?? null}
        isPending={upload.isPending}
        className="aspect-[226/318]"
        onPick={(file) => upload.mutate(file)}
      />
      <span className="flex h-5 items-center justify-center gap-1 text-muted-foreground">
        {KINDS[kind]}
        {slot !== null && slot.state !== "live" && (
          <Badge variant="outline">{slot.state === "new" ? "New" : "Changed"}</Badge>
        )}
      </span>
    </div>
  );
}
