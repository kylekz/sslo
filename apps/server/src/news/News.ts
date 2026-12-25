import { type EventKind, gameCodeOf, isRunning, isRunOf } from "@sslo/content/events";
import { momentOf } from "@sslo/content/koreanDays";
import type { SongScope } from "@sslo/content/missions";
import { datesOf, linkedRun, type NewsBanner, type NewsLink } from "@sslo/content/news";
import { isOnSaleAt } from "@sslo/content/storeItems";
import { Context, DateTime, Effect, Layer } from "effect";
import { bundleTab } from "../content/bundleTables.ts";
import { COLLECTING } from "../content/eventTables.ts";
import { LiveContent, type Revision } from "../content/LiveContent.ts";
import { isThemeOn, MISSIONS, SHOP_TABS, songsUri } from "../content/missionTables.ts";
import { downloadAddresses } from "../content/tables.ts";
import { isStillOn } from "../events/runs.ts";
import { Content } from "../http/Content.ts";

/** An address that the game does not know, so a tap does nothing. It leaves out banners without any. */
const NOWHERE = "ss://none";

/** The list of artist packs in the shop. */
const ARTIST_PACKS_TAB = 8000;

type ShopTab = Extract<NewsLink, { kind: "shop" }>["tab"];

/** Without a limited theme or an offer, the shop would open on an empty page, so the card packs stand in. */
const shopTabOf = (tab: ShopTab, revision: Revision, time: number): number => {
  switch (tab) {
    case "card_packs":
      return SHOP_TABS.packs;
    case "limited_packs":
      return isThemeOn(revision, time, time + 1) ? SHOP_TABS.limited : SHOP_TABS.packs;
    case "offers": {
      const offer = revision.catalog.bundles.find((bundle) => isOnSaleAt(bundle, time));
      return offer === undefined ? SHOP_TABS.packs : bundleTab(offer);
    }
    case "artist_packs":
      return ARTIST_PACKS_TAB;
  }
};

/** Whether the player's game has these songs. */
const knows = ({ catalog, songs }: Revision, scope: SongScope): boolean => {
  switch (scope.kind) {
    case "any":
      return true;
    case "group":
      return catalog.groups.some(({ code }) => code === scope.group);
    case "song":
      return songs.has(scope.song);
  }
};

const eventUri = (kind: EventKind, code: number): string => {
  switch (kind) {
    case "collecting":
      return `ss://event?eventType=${COLLECTING}&eventCode=${code}`;
    case "missions":
      return `ss://event?eventType=${MISSIONS}&eventCode=${code}`;
    case "star_pass":
      return `ss://starpass?eventCode=${code}&type=reward`;
    case "calendar":
      return `ss://attendance?code=${code}`;
  }
};

/** Undefined if the player's game does not have what the banner leads to, because it was published after their login. */
const targetOf = (
  { link }: NewsBanner,
  newest: Revision,
  atLogin: Revision,
  time: number,
): string | undefined => {
  switch (link.kind) {
    case "none":
      return NOWHERE;
    case "web":
      return link.address;
    case "shop":
      return `ss://store?menu=${shopTabOf(link.tab, atLogin, time)}`;
    case "songs":
      return knows(atLogin, link.songs) ? songsUri(link.songs) : undefined;
    case "event": {
      const { catalog, content } = atLogin;
      const run = linkedRun({ link }, content.events);
      if (run === undefined || !catalog.events.some((event) => isRunOf(run, event)))
        return undefined;
      // A banner can also announce an event before it starts
      return isStillOn(run, newest, time) ? eventUri(run.kind, gameCodeOf(run)) : NOWHERE;
    }
  }
};

/** The game's numbers for whom a banner is for: players in Korean, and everybody else. */
const LANGUAGES = { all: [0, 1], korean: [0], others: [1] } satisfies Record<
  NewsBanner["language"],
  ReadonlyArray<number>
>;

/**
 * The box in the lobby, and the window behind the button "Event". The upper half of that is for events, and stretches
 * pictures to its own height. It says that there is no event if it is empty.
 *
 * The window needs all events before the others. A tap on the third event opens the third banner of the whole list
 * (`EventBannersPopup.OnNewsItem`).
 */
const placesOf = ({ picture, eventPicture }: NewsBanner, place: number, count: number) => [
  { bannerLocate: 1, bannerPosition: 0, orderIndex: place, picture },
  eventPicture === null
    ? { bannerLocate: 0, bannerPosition: 0, orderIndex: count + place, picture }
    : { bannerLocate: 0, bannerPosition: 1, orderIndex: place, picture: eventPicture },
];

/** The game keeps a picture under the number of its banner, and needs a number for each language and place. */
const ROWS_EACH = 10;

const make = Effect.gen(function* () {
  const live = yield* LiveContent;
  const { assetContext } = yield* Content;
  const { addressOf } = downloadAddresses(assetContext);

  /** The banners for the player that are on now, in the form that the game needs. */
  const list = Effect.gen(function* () {
    const { epochMilliseconds: time } = yield* DateTime.now;
    const newest = yield* live.current;
    const atLogin = yield* live.atLogin;
    return newest.catalog.news.flatMap((banner, place, { length: count }) => {
      const dates = datesOf(banner, newest.content.events);
      const uri = targetOf(banner, newest, atLogin, time);
      if (dates === undefined || uri === undefined || !isRunning(dates, time)) return [];
      return LANGUAGES[banner.language].flatMap((targetLanguage) =>
        placesOf(banner, place, count).map(({ picture, ...where }, index, { length }) => ({
          objectID: banner.code * ROWS_EACH + targetLanguage * length + index,
          targetLanguage,
          image: addressOf(picture),
          uri,
          // A page in the phone's browser, and not in a window of the game
          externalUrl: banner.link.kind === "web" ? 1 : 0,
          // For the dates in the window, which our banners do not have. The game cannot do without it
          textColor: "",
          ...where,
          startAtuse: false,
          endAtuse: false,
          newIconUse: false,
          popularIconUse: false,
          deadlineIconUse: false,
          startAt: momentOf(dates.startsAt),
          endAt: momentOf(dates.endsAt),
        })),
      );
    });
  });

  return { list };
});

/** The banners in the lobby. */
export class News extends Context.Service<News, Effect.Success<typeof make>>()(
  "@sslo/server/news/News",
) {
  static readonly layer = Layer.effect(News, make);
}
