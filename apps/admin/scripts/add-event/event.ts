import { EventText } from "@sslo/content/events";
import { GRADE_LETTERS } from "@sslo/content/grades";
import { KoreanMinute } from "@sslo/content/koreanDays";
import { Prize } from "@sslo/content/prizes";
import { Schema } from "effect";

const ABOUT = {
  name: EventText,
  /** In the list of events. */
  help: EventText,
  /** When it is on, in Korea. */
  times: Schema.Struct({ startsAt: KoreanMinute, endsAt: KoreanMinute }).check(
    Schema.makeFilter(({ startsAt, endsAt }) => startsAt < endsAt),
  ),
};

/** A collecting event, which has the boxes of the original ones. */
const Collecting = Schema.Struct({
  kind: Schema.Literal("collecting"),
  ...ABOUT,
  /** What players collect. */
  item: EventText,
  /** In the window with the boxes. */
  description: EventText,
  /** The limited theme whose cards are in the boxes. The panel has it already. */
  theme: Schema.NonEmptyString,
});
export type CollectingDescription = typeof Collecting.Type;

const Count = Schema.Int.check(Schema.isGreaterThan(0));

/** What to do for a mission. Songs, albums and themes have their names here, because only the panel knows their numbers. */
const NamedGoal = Schema.Union([
  /** Any song, unless there is one, or the album it has to be from. */
  Schema.Struct({
    kind: Schema.Literal("songs"),
    song: Schema.optionalKey(Schema.String),
    album: Schema.optionalKey(Schema.String),
    difficulty: Schema.optionalKey(Schema.Literals(["easy", "normal", "hard"])),
    /** Without a miss, which the game shows as three stars. */
    isWithoutMiss: Schema.optionalKey(Schema.Boolean),
    isFullCombo: Schema.optionalKey(Schema.Boolean),
    count: Count,
  }),
  Schema.Struct({ kind: Schema.Literal("cards"), theme: Schema.String, count: Count }),
  Schema.Struct({ kind: Schema.Literal("power_ups"), album: Schema.String, count: Count }),
  /** Everything else in the same tab, or in the event. */
  Schema.Struct({ kind: Schema.Literal("all"), of: Schema.Literals(["tab", "event"]) }),
]);
export type NamedGoal = typeof NamedGoal.Type;

const NamedReward = Schema.Union([
  Prize,
  Schema.Struct({
    kind: Schema.Literal("theme_cards"),
    theme: Schema.String,
    grade: Schema.Literals(GRADE_LETTERS),
    isPrism: Schema.Boolean,
    quantity: Count,
  }),
]);
export type NamedReward = typeof NamedReward.Type;

const Missions = Schema.Struct({
  kind: Schema.Literal("missions"),
  ...ABOUT,
  /** The name of the last page. */
  footerTitle: EventText,
  tabs: Schema.NonEmptyArray(
    Schema.Struct({
      title: EventText,
      /** Above its missions. */
      description: EventText,
      missions: Schema.NonEmptyArray(Schema.Struct({ goal: NamedGoal, reward: NamedReward })),
    }),
  ),
});
export type MissionsDescription = typeof Missions.Type;

/** What custom/<folder>/event/event.json says. */
export const EventDescription = Schema.Union([Collecting, Missions]);
export type EventDescription = typeof EventDescription.Type;

/** Every picture of an event, from the root of the repository. */
export const PICTURES = {
  collecting: (folder: string) => ({
    itemPicture: `custom/${folder}/event/item.png`,
    background: `custom/${folder}/event/background.png`,
    banner: `custom/${folder}/event/banner.png`,
  }),
  missions: (folder: string) => ({
    banner: `custom/${folder}/event/banner.png`,
    footer: `custom/${folder}/event/footer.png`,
    backdrop: `custom/${folder}/event/backdrop.png`,
    /** Behind the missions of all tabs. */
    tab: `custom/${folder}/event/tab.png`,
  }),
};
