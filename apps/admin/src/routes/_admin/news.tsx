import { Choice } from "@/components/choice";
import { SongChoice } from "@/components/song-choice";
import { StoreDialog } from "@/components/store-dialog";
import { ItemNameField, SaleFields } from "@/components/store-fields";
import { StoreList } from "@/components/store-list";
import { SwitchField } from "@/components/switch-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { UploadedPicture } from "@/components/uploaded-picture";
import { useChange } from "@/hooks/use-change";
import { describeTimes, eventName } from "@/lib/describe";
import { bannerOf } from "@/lib/events";
import { type Finished, missing } from "@/lib/finished";
import { $moveNews, $saveNews } from "@/lib/functions/news";
import { addressOf } from "@/lib/picture-address";
import { newsPicture } from "@/lib/pictures";
import { contentQuery, eventsQuery, missionOptionsQuery, newsQuery } from "@/lib/queries/content";
import { REFUSALS } from "@/lib/refusals";
import type { ChangeResult } from "@/lib/server/forms.server";
import type { NewsDesign, NewsItem } from "@/lib/server/newsLibrary.server";
import { uploadEventPicture, uploadPicture } from "@/lib/uploads";
import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type EventRun, isRunOf } from "@sslo/content/events";
import { addDays, dayAt, momentOf } from "@sslo/content/koreanDays";
import { linkedRun, NEWS_SHOP_TABS, type NewsLink, WebAddress } from "@sslo/content/news";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Schema } from "effect";
import { useId, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_admin/news")({
  loader: ({ context: { queryClient } }) =>
    Promise.all([
      queryClient.query(newsQuery),
      queryClient.query(eventsQuery),
      queryClient.query(missionOptionsQuery),
    ]),
  component: News,
});

const TABS = {
  card_packs: "Card packs",
  limited_packs: "Limited packs, or card packs while there are none",
  offers: "Offers, or card packs while there are none",
  artist_packs: "Artist packs",
} satisfies Record<(typeof NEWS_SHOP_TABS)[number], string>;

const LANGUAGES = [
  { value: "all", label: "Everyone" },
  { value: "korean", label: "Players in Korean" },
  { value: "others", label: "Players in every other language" },
] as const;

/** Says in words where a banner leads. */
const useDescribeLink = () => {
  const events = useSuspenseQuery(eventsQuery).data;
  const { draft } = useSuspenseQuery(contentQuery).data;
  const { songs, groups } = useSuspenseQuery(missionOptionsQuery).data;
  const nameIn = (all: typeof groups | typeof songs, code: number) =>
    all.find((one) => one.code === code)?.name ?? `${code}`;
  return (link: NewsLink): string => {
    switch (link.kind) {
      case "none":
        return "Nowhere";
      case "web":
        return link.address;
      case "shop":
        return `Shop: ${TABS[link.tab]}`;
      case "event": {
        const run = linkedRun({ link }, draft.events);
        return run === undefined ? "An event that does not run" : eventName({ events }, run);
      }
      case "songs":
        switch (link.songs.kind) {
          case "any":
            return "List of songs";
          case "group":
            return `Songs of ${nameIn(groups, link.songs.group)}`;
          case "song":
            return `Song ${nameIn(songs, link.songs.song)}`;
        }
    }
  };
};

function News() {
  const banners = useSuspenseQuery(newsQuery).data;
  const { draft } = useSuspenseQuery(contentQuery).data;
  const describeLink = useDescribeLink();
  const [open, setOpen] = useState<{ readonly banner?: NewsItem }>();
  const move = useChange({
    change: (data: { code: number; by: -1 | 1 }) => $moveNews({ data }),
    onSuccess: () => undefined,
  });
  const datesOf = ({ link, times }: NewsItem): string => {
    if (times.kind === "dates") return describeTimes(times);
    const run = linkedRun({ link }, draft.events);
    return run === undefined ? "While its event is on" : describeTimes(run);
  };

  return (
    <StoreList
      title="News"
      description="Banners in the lobby. The game shows them one after the other, and all of them behind the button “Event”."
      newLabel="New banner"
      items={banners}
      nameOf={({ name }) => name}
      detailOf={datesOf}
      columns={[
        {
          title: "Banner",
          cell: ({ picture }) => (
            <img src={addressOf(picture)} alt="" loading="lazy" className="h-12 rounded-md" />
          ),
        },
        { title: "Opens", cell: ({ link }) => describeLink(link) },
        {
          title: "Order",
          cell: ({ code, name }) => {
            const place = banners.findIndex((banner) => banner.code === code);
            return (
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${name} up`}
                  disabled={place === 0 || move.isPending}
                  onClick={() => move.mutate({ code, by: -1 })}
                >
                  <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${name} down`}
                  disabled={place === banners.length - 1 || move.isPending}
                  onClick={() => move.mutate({ code, by: 1 })}
                >
                  <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
                </Button>
              </div>
            );
          },
        },
      ]}
      onNew={() => setOpen({})}
      onOpen={(banner) => setOpen({ banner })}
    >
      {open && <NewsDialog banner={open.banner} onClose={() => setOpen(undefined)} />}
    </StoreList>
  );
}

/** What the window changes. A new banner has no picture yet, and dates of its own that can be empty. */
type Draft = Omit<NewsDesign, "picture" | "eventPicture" | "times"> & {
  readonly picture: string | null;
  readonly followsEvent: boolean;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
};

const newBanner = (now: number): Draft => {
  const today = dayAt(now);
  return {
    name: "",
    picture: null,
    language: "all",
    link: { kind: "none" },
    followsEvent: true,
    startsAt: `${today}T00:00`,
    endsAt: `${addDays(today, 14)}T00:00`,
  };
};

const draftOf = (
  { code: _, status: __, eventPicture: ___, times, ...banner }: NewsItem,
  now: number,
): Draft => {
  const { startsAt, endsAt } = newBanner(now);
  return { startsAt, endsAt, ...banner, followsEvent: times.kind === "event", ...times };
};

const isAddress = Schema.is(WebAddress);

/** The picture for the window behind the button "Event" is made when it is saved. */
type Finish = Omit<NewsDesign, "eventPicture">;

const save = async (code: number | null, design: Finish): Promise<ChangeResult> => {
  const eventPicture =
    design.link.kind === "event" ? await uploadEventPicture(addressOf(design.picture)) : null;
  return eventPicture === undefined
    ? "unusable_picture"
    : $saveNews({ data: { code, design: { ...design, eventPicture } } });
};

/** The finished banner, or what it still needs. */
const finish = (draft: Draft): Finished<Finish> => {
  const { name, picture, language, link, followsEvent, startsAt, endsAt } = draft;
  if (picture === null) return missing("Add a picture, or let the panel draw one.");
  if (link.kind === "web" && !isAddress(link.address))
    return missing(
      "The address has to start with https:// and cannot have spaces, letters with accents or a % in it.",
    );
  const design = { name, picture, language, link };
  if (link.kind === "event" && followsEvent)
    return { kind: "ready", design: { ...design, times: { kind: "event" } } };
  if (startsAt === null || endsAt === null || startsAt >= endsAt)
    return missing("It has to end after it starts.");
  return { kind: "ready", design: { ...design, times: { kind: "dates", startsAt, endsAt } } };
};

function NewsDialog({ banner, onClose }: { banner?: NewsItem; onClose: () => void }) {
  const { now } = useSuspenseQuery(contentQuery).data;
  const [draft, setDraft] = useState<Draft>(() =>
    banner === undefined ? newBanner(now) : draftOf(banner, now),
  );
  const change = (changed: Partial<Draft>) => setDraft((current) => ({ ...current, ...changed }));
  const { link } = draft;

  return (
    <StoreDialog
      item="news"
      saved={banner}
      title={banner?.name ?? "New banner"}
      description="Players see it after the next publication, once it starts."
      finished={finish(draft)}
      save={(design) => save(banner?.code ?? null, design)}
      onClose={onClose}
    >
      <ItemNameField value={draft.name} onChange={(name) => change({ name })} />
      <LinkFields link={link} onChange={(changed) => change({ link: changed })} />
      <BannerPicture draft={draft} onChange={(picture) => change({ picture })} />
      <Choice
        label="Who sees it"
        value={draft.language}
        choices={LANGUAGES}
        onChange={(language) => change({ language })}
      >
        A picture only has one language. Make a second banner for the others if it has words on it.
      </Choice>
      {link.kind === "event" && (
        <SwitchField
          label="As long as the event is on"
          isOn={draft.followsEvent}
          onChange={(followsEvent) => change({ followsEvent })}
        />
      )}
      {(link.kind !== "event" || !draft.followsEvent) && (
        <SaleFields startsAt={draft.startsAt} endsAt={draft.endsAt} onChange={change} />
      )}
    </StoreDialog>
  );
}

const KINDS = [
  { value: "none", label: "Nothing" },
  { value: "event", label: "An event" },
  { value: "shop", label: "The shop" },
  { value: "songs", label: "Songs" },
  { value: "web", label: "A page on the web" },
] as const satisfies ReadonlyArray<{ value: NewsLink["kind"]; label: string }>;

function LinkFields({ link, onChange }: { link: NewsLink; onChange: (link: NewsLink) => void }) {
  const { draft, now } = useSuspenseQuery(contentQuery).data;
  const events = useSuspenseQuery(eventsQuery).data;
  const options = useSuspenseQuery(missionOptionsQuery).data;
  const id = useId();
  const nameOf = (run: EventRun) => `${eventName({ events }, run)}, ${describeTimes(run)}`;
  // Somebody who opens an old banner still sees what it led to
  const runs = draft.events.filter(
    ({ id: run, endsAt }) => momentOf(endsAt) > now || (link.kind === "event" && link.run === run),
  );
  const [next] = runs;
  /** What a link of each kind starts with. */
  const first = {
    none: { kind: "none" },
    event: next && { kind: "event", run: next.id },
    shop: { kind: "shop", tab: "card_packs" },
    songs: { kind: "songs", songs: { kind: "any" } },
    web: { kind: "web", address: "https://" },
  } satisfies Record<NewsLink["kind"], NewsLink | undefined>;

  return (
    <>
      <Choice
        label="What it opens"
        value={link.kind}
        choices={KINDS.filter(({ value }) => first[value] !== undefined || value === link.kind)}
        onChange={(kind) => onChange(first[kind] ?? link)}
      >
        {next === undefined ? "To lead to an event, put that on the schedule first." : undefined}
      </Choice>
      {link.kind === "event" && (
        <Choice
          label="Event"
          value={link.run}
          choices={[
            ...runs.map((run) => ({ value: run.id, label: nameOf(run) })),
            ...(linkedRun({ link }, runs) === undefined
              ? [{ value: link.run, label: "An event that does not run" }]
              : []),
          ]}
          onChange={(run) => onChange({ kind: "event", run })}
        >
          A tap does nothing before the event starts and after it ends.
        </Choice>
      )}
      {link.kind === "shop" && (
        <Choice
          label="Part of the shop"
          value={link.tab}
          choices={NEWS_SHOP_TABS.map((tab) => ({ value: tab, label: TABS[tab] }))}
          onChange={(tab) => onChange({ kind: "shop", tab })}
        />
      )}
      {link.kind === "songs" && (
        <SongChoice
          scope={link.songs}
          options={options}
          onChange={(songs) => onChange({ kind: "songs", songs })}
        />
      )}
      {link.kind === "web" && (
        <Field>
          <FieldLabel htmlFor={id}>Address</FieldLabel>
          <Input
            id={id}
            type="url"
            required
            maxLength={500}
            value={link.address}
            onChange={({ target }) => onChange({ kind: "web", address: target.value.trim() })}
          />
          <FieldDescription>It opens in the browser of the phone.</FieldDescription>
        </Field>
      )}
    </>
  );
}

function BannerPicture({
  draft: { name, link, picture },
  onChange,
}: {
  draft: Draft;
  onChange: (picture: string) => void;
}) {
  const { draft } = useSuspenseQuery(contentQuery).data;
  const events = useSuspenseQuery(eventsQuery).data;
  const run = linkedRun({ link }, draft.events);
  const event = run && events.find((candidate) => isRunOf(run, candidate));
  const draw = useChange({
    change: async () =>
      uploadPicture(
        "newsBanner",
        await newsPicture(name, event === undefined ? null : bannerOf(event)),
      ),
    onSuccess: (path) => {
      if (path === null) toast.error(REFUSALS.unusable_picture);
      else onChange(path);
    },
  });
  return (
    <div className="flex max-w-80 flex-col gap-2">
      <UploadedPicture
        label="Picture"
        hint="330 × 120. The lobby shows a row of dots over the lowest 18"
        className="aspect-[330/120]"
        kind="newsBanner"
        path={picture}
        onUpload={onChange}
      />
      <Button
        type="button"
        variant="outline"
        disabled={draw.isPending || name.trim() === ""}
        onClick={() => draw.mutate()}
      >
        Draw it with the name
      </Button>
    </div>
  );
}
