import { EventText } from "@sslo/content/events";
import { GRADE_LETTERS } from "@sslo/content/grades";
import { KoreanMinute } from "@sslo/content/koreanDays";
import { PACK_KINDS, PACK_SIZES, Prize } from "@sslo/content/prizes";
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
const NAMED_DEEDS = [
  /** Any song, unless there is one, or the album it has to be from. Both are for a title that two albums have. */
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
  Schema.Struct({
    kind: Schema.Literal("cards"),
    theme: Schema.optionalKey(Schema.String),
    /** This grade or a better one. */
    grade: Schema.optionalKey(Schema.Literals(GRADE_LETTERS)),
    isWithoutUpgrades: Schema.optionalKey(Schema.Boolean),
    count: Count,
  }),
  /** Only those that work. */
  Schema.Struct({
    kind: Schema.Literal("power_ups"),
    album: Schema.optionalKey(Schema.String),
    grade: Schema.optionalKey(Schema.Literals(GRADE_LETTERS)),
    count: Count,
  }),
] as const;
const NamedDeed = Schema.Union(NAMED_DEEDS);
export type NamedDeed = typeof NamedDeed.Type;

const NamedGoal = Schema.Union([
  ...NAMED_DEEDS,
  /** Everything else in the same tab, or in the event. */
  Schema.Struct({ kind: Schema.Literal("all"), of: Schema.Literals(["tab", "event"]) }),
]);
export type NamedGoal = typeof NamedGoal.Type;

const NamedReward = Schema.Union([
  Prize,
  Schema.Struct({
    kind: Schema.Literal("theme_cards"),
    theme: Schema.String,
    /** Whose cards, or anyone's without it. */
    artist: Schema.optionalKey(Schema.String),
    grade: Schema.Literals(GRADE_LETTERS),
    isPrism: Schema.Boolean,
    quantity: Count,
  }),
  /** A pack with regular cards of one album. */
  Schema.Struct({
    kind: Schema.Literal("album_pack"),
    album: Schema.String,
    pack: Schema.Literals(PACK_KINDS),
    size: Schema.Literals(PACK_SIZES),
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

const Pass = Schema.Struct({
  kind: Schema.Literal("star_pass"),
  ...ABOUT,
  /** The name of another pass, which has the prices, the points and all rewards and missions that are not here. */
  like: Schema.NonEmptyString,
  /** Rewards that are different, by their level. */
  levels: Schema.Array(
    Schema.Struct({
      level: Count,
      free: Schema.optionalKey(NamedReward),
      premium: Schema.optionalKey(NamedReward),
      /** Whether players see the picture of the best reward until they are on this level. */
      hasPreview: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  /** Takes the place of the last mission of each weekday, from Sunday on. */
  daily: Schema.Array(NamedDeed).check(Schema.isMinLength(7), Schema.isMaxLength(7)),
  /** All missions of each week. */
  weekly: Schema.NonEmptyArray(
    Schema.NonEmptyArray(Schema.Struct({ goal: NamedDeed, points: Count })),
  ),
});
export type PassDescription = typeof Pass.Type;

/** What custom/<folder>/event/event.json says. */
export const EventDescription = Schema.Union([Collecting, Missions, Pass]);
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
  star_pass: (folder: string) => ({
    banner: `custom/${folder}/event/banner.png`,
    /** The best reward, next to the levels and in the shop. */
    preview: `custom/${folder}/event/preview.png`,
  }),
};
