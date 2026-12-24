import { Effect, Schema } from "effect";
import { type EventRun, isRunning } from "./events.ts";
import { KoreanMinute } from "./koreanDays.ts";
import { SongScope } from "./missions.ts";

/** Where a picture is, below the address the game downloads its files from. */
const PicturePath = Schema.String;

/**
 * An address that the phone opens in its browser. The game decodes some characters and takes out spaces before that, so
 * only those are allowed that stay the same. A name and a password in front of the host would only mislead.
 */
export const WebAddress = Schema.String.check(
  Schema.isMaxLength(500),
  Schema.isPattern(/^https:\/\/[a-z\d-]+(\.[a-z\d-]+)+(:\d+)?([/?#][\w.~!$&'()*+,;=:@/?#-]*)?$/i),
);

/** The tabs of the shop that a banner can open. Limited packs and offers are only there on some days. */
export const NEWS_SHOP_TABS = ["card_packs", "limited_packs", "offers", "artist_packs"] as const;

/** Where a banner leads when a player taps it. */
export const NewsLink = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("none") }),
  /** A run on the schedule, of any kind of event. */
  Schema.Struct({ kind: Schema.Literal("event"), run: Schema.Int }),
  Schema.Struct({ kind: Schema.Literal("shop"), tab: Schema.Literals(NEWS_SHOP_TABS) }),
  Schema.Struct({ kind: Schema.Literal("songs"), songs: SongScope }),
  Schema.Struct({ kind: Schema.Literal("web"), address: WebAddress }),
]);
export type NewsLink = typeof NewsLink.Type;

/** When a banner is in the lobby. */
export const NewsTimes = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("dates"),
    startsAt: KoreanMinute,
    endsAt: KoreanMinute,
  }).check(Schema.makeFilter(({ startsAt, endsAt }) => startsAt < endsAt)),
  /** As long as the event that it leads to is on, also if that moves. */
  Schema.Struct({ kind: Schema.Literal("event") }),
]);
export type NewsTimes = typeof NewsTimes.Type;

/** The game can only tell Korean from all other languages. */
export const NEWS_LANGUAGES = ["all", "korean", "others"] as const;

/** A banner in the lobby. */
export const NewsBanner = Schema.Struct({
  code: Schema.Int,
  /** Only for the panel. Players see the picture. */
  name: Schema.String,
  picture: PicturePath,
  /** The same, but twice as high, for the events in the window behind the button "Event". Null for all other banners. */
  eventPicture: Schema.NullOr(PicturePath).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
  ),
  language: Schema.Literals(NEWS_LANGUAGES),
  link: NewsLink,
  times: NewsTimes,
}).check(Schema.makeFilter(({ link, times }) => times.kind === "dates" || link.kind === "event"));
export type NewsBanner = typeof NewsBanner.Type;

/** The run that a banner leads to. Undefined if it leads somewhere else, or if the run is off the schedule. */
export const linkedRun = (
  { link }: Pick<NewsBanner, "link">,
  runs: ReadonlyArray<EventRun>,
): EventRun | undefined =>
  link.kind === "event" ? runs.find(({ id }) => id === link.run) : undefined;

/** The dates of a banner. Undefined for one that follows an event which is off the schedule. */
export const datesOf = (
  banner: Pick<NewsBanner, "link" | "times">,
  runs: ReadonlyArray<EventRun>,
): Pick<EventRun, "startsAt" | "endsAt"> | undefined =>
  banner.times.kind === "dates" ? banner.times : linkedRun(banner, runs);

export const isShown = (
  banner: Pick<NewsBanner, "link" | "times">,
  runs: ReadonlyArray<EventRun>,
  time: number,
): boolean => {
  const dates = datesOf(banner, runs);
  return dates !== undefined && isRunning(dates, time);
};
