import { KoreanDay } from "@sslo/content/koreanDays";
import { Schema } from "effect";
import { placesOf } from "../add-album/album";

/** What custom/<folder>/theme.json says about a limited theme. */
export const LimitedTheme = Schema.Struct({
  name: Schema.NonEmptyString,
  /** The album it belongs to, which the panel has already. */
  album: Schema.NonEmptyString,
  /** Who has a card in it, in the order of the deck. A single one has three. */
  artists: Schema.NonEmptyArray(Schema.String),
  /** When its packs are on sale. They leave at midnight in Korea, after the last day. */
  days: Schema.Struct({ first: KoreanDay, last: KoreanDay }).check(
    Schema.makeFilter(({ first, last }) => first <= last),
  ),
  /** Whether news/banner.png is in the lobby on the same days, and opens the packs. */
  hasBanner: Schema.Boolean,
});
export type LimitedTheme = typeof LimitedTheme.Type;

/** Every file of a theme, from the root of the repository. */
export const filesOf = (folder: string, theme: LimitedTheme) => {
  const at = `custom/${folder}`;
  return {
    border: `${at}/border/border.png`,
    onCards: `${at}/lettering/on-cards.png`,
    belowDecks: `${at}/lettering/below-decks.png`,
    banner: theme.hasBanner ? `${at}/news/banner.png` : undefined,
    cards: placesOf(theme).map((place) => `${at}/${place}/card.jpg`),
  };
};
