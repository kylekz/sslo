import { EventText } from "@sslo/content/events";
import { KoreanMinute } from "@sslo/content/koreanDays";
import { Schema } from "effect";

/** What custom/<folder>/event/event.json says about a collecting event, which has the boxes of the original ones. */
export const CollectingDescription = Schema.Struct({
  name: EventText,
  /** What players collect. */
  item: EventText,
  /** In the window with the boxes. */
  description: EventText,
  /** In the list of events. */
  help: EventText,
  /** The limited theme whose cards are in the boxes. The panel has it already. */
  theme: Schema.NonEmptyString,
  /** When it is on, in Korea. */
  times: Schema.Struct({ startsAt: KoreanMinute, endsAt: KoreanMinute }).check(
    Schema.makeFilter(({ startsAt, endsAt }) => startsAt < endsAt),
  ),
});
export type CollectingDescription = typeof CollectingDescription.Type;

/** Every picture of an event, from the root of the repository. */
export const picturesOf = (folder: string) => ({
  itemPicture: `custom/${folder}/event/item.png`,
  background: `custom/${folder}/event/background.png`,
  banner: `custom/${folder}/event/banner.png`,
});
