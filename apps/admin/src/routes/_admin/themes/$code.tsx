import { Page } from "@/components/page";
import { ThemeLookForm } from "@/components/theme-look-form";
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
import { Spinner } from "@/components/ui/spinner";
import { useChange } from "@/hooks/use-change";
import {
  $changeTheme,
  $deleteTheme,
  $putCard,
  $removeCards,
  type ThemeResult,
} from "@/lib/functions/themes";
import { cardPictures } from "@/lib/pictures";
import { framesQuery, themeQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useId } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/themes/$code")({
  params: {
    parse: ({ code }) => {
      if (!/^\d{1,9}$/.test(code)) throw notFound();
      return { code: Number(code) };
    },
    stringify: ({ code }) => ({ code: `${code}` }),
  },
  loader: ({ context: { queryClient }, params: { code } }) =>
    Promise.all([queryClient.query(themeQuery(code)), queryClient.query(framesQuery)]),
  notFoundComponent: () => (
    <Page title="Themes">
      <p>There is no theme with this number.</p>
    </Page>
  ),
  component: ThemePage,
});

const PROBLEMS = {
  is_final: "This theme was published in the meantime, so it cannot change any more.",
  is_scheduled: "Take it off the schedule first.",
  unusable_picture: "The game cannot show this picture. Try another one.",
} satisfies Record<Exclude<ThemeResult, "saved">, string>;

const report = (result: ThemeResult) => {
  if (result !== "saved") toast.error(PROBLEMS[result]);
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
    onSuccess: (result) => (result === "saved" ? toast.success("Saved.") : report(result)),
  });
  const remove = useChange({
    change: () => $deleteTheme({ data: { code } }),
    onSuccess: (result) =>
      result === "saved" ? navigate({ to: "/themes" }) : toast.error(PROBLEMS[result]),
  });
  const withPicture = theme.members.filter(({ normal }) => normal !== null).length;

  return (
    <Page
      title={theme.name}
      description={
        theme.isEditable
          ? "Nobody sees this theme yet. After you publish it on the schedule, players can own its cards and it stays as it is."
          : theme.isCustom
            ? "Players can own these cards, so they cannot change any more."
            : "These cards came with the original game."
      }
    >
      {theme.isEditable && (
        <Card>
          <CardHeader>
            <CardTitle>{theme.group}</CardTitle>
          </CardHeader>
          <CardContent>
            <ThemeLookForm
              key={`${theme.name}:${theme.frame}`}
              look={theme}
              submitLabel="Save"
              isPending={change.isPending}
              onSubmit={(form) => change.mutate(form)}
            >
              <AlertDialog>
                <AlertDialogTrigger render={<Button variant="destructive" />}>
                  Delete theme
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {theme.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Its card pictures are deleted too. This cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={() => remove.mutate(undefined)}
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </ThemeLookForm>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Cards</CardTitle>
          <CardDescription>
            {theme.isEditable
              ? `${withPicture} of ${theme.members.length} members have a picture. Members without one get no card. Pictures are cropped to the shape of a card, 226 × 318.`
              : theme.group}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
          {theme.members
            .filter(({ normal, prism }) => theme.isEditable || normal !== null || prism !== null)
            .map((member) => (
              <Member
                key={member.code}
                theme={code}
                member={member}
                isEditable={theme.isEditable}
              />
            ))}
        </CardContent>
        {theme.isEditable && (
          <CardFooter className="text-muted-foreground">
            A prism card is a rarer and stronger version. Without its own picture, it uses the
            normal one.
          </CardFooter>
        )}
      </Card>
    </Page>
  );
}

type MemberCards = {
  readonly code: number;
  readonly name: string;
  readonly normal: string | null;
  readonly prism: string | null;
};

function Member({
  theme,
  member,
  isEditable,
}: {
  theme: number;
  member: MemberCards;
  isEditable: boolean;
}) {
  const removeCards = useChange({
    change: () => $removeCards({ data: { theme, member: member.code } }),
    onSuccess: report,
  });

  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-6 items-center justify-between gap-2">
        <h2 className="font-medium">{member.name}</h2>
        {isEditable && member.normal !== null && (
          <Button
            variant="ghost"
            size="sm"
            disabled={removeCards.isPending}
            onClick={() => removeCards.mutate(undefined)}
          >
            Remove
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(["normal", "prism"] as const).map((kind) => (
          <CardSlot
            key={kind}
            theme={theme}
            member={member}
            kind={kind}
            picture={member[kind]}
            isEditable={isEditable}
          />
        ))}
      </div>
    </section>
  );
}

const KINDS = { normal: "Normal", prism: "Prism" } as const;

function CardSlot({
  theme,
  member,
  kind,
  picture,
  isEditable,
}: {
  theme: number;
  member: MemberCards;
  kind: keyof typeof KINDS;
  picture: string | null;
  isEditable: boolean;
}) {
  const id = useId();
  const upload = useChange({
    change: async (file: File) => {
      const { small, large } = await cardPictures(file);
      const data = new FormData();
      data.set("theme", `${theme}`);
      data.set("member", `${member.code}`);
      data.set("kind", kind);
      data.set("small", small);
      data.set("large", large);
      return $putCard({ data });
    },
    onSuccess: report,
  });

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={isEditable ? id : undefined}
        className="relative grid aspect-[226/318] place-items-center overflow-hidden rounded-md border bg-muted text-muted-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring data-editable:cursor-pointer data-editable:hover:bg-input/50"
        data-editable={isEditable || undefined}
      >
        {picture !== null && (
          <img
            src={picture}
            alt={`${member.name}, ${kind}`}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
        )}
        {upload.isPending ? (
          <Spinner className="relative" />
        ) : (
          picture === null && <span className="p-1 text-center">{isEditable ? "Add" : "None"}</span>
        )}
        {isEditable && (
          <input
            id={id}
            type="file"
            accept="image/*"
            aria-label={`Picture for ${member.name}, ${kind}`}
            className="sr-only"
            disabled={upload.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) upload.mutate(file);
              // Picking the same file again counts as a new choice
              event.target.value = "";
            }}
          />
        )}
      </label>
      <span className="text-center text-muted-foreground">{KINDS[kind]}</span>
    </div>
  );
}
