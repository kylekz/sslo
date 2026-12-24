import { PERIOD } from "@sslo/content/events";
import type { EventText } from "@sslo/content/texts";
import { Schema } from "effect";
import type { NewText, Rows } from "./tables.ts";

const Original = Schema.Struct({
  code: Schema.Int,
  enUS: Schema.String,
  koKR: Schema.NullOr(Schema.String),
});

/**
 * Gives texts their numbers in the game. One that the game has already keeps the number it has there, together with
 * its translations. Only the others are added, which makes every player load all texts again.
 */
export const makeTextBook = (rows: Rows) => {
  const byEnglish = new Map<string, number>();
  const byBoth = new Map<string, number>();
  const keyOf = (text: string, korean: string) => `${text.trim()}\n\n${korean.trim()}`;
  const remember = (code: number, text: string, korean: string) => {
    if (!byEnglish.has(text.trim())) byEnglish.set(text.trim(), code);
    if (!byBoth.has(keyOf(text, korean))) byBoth.set(keyOf(text, korean), code);
  };
  for (const { code, enUS, koKR } of rows.filter(Schema.is(Original)))
    remember(code, enUS, koKR ?? "");

  const added: Array<NewText> = [];
  const find = ({ english, korean }: EventText): number | undefined =>
    korean === null ? byEnglish.get(english.trim()) : byBoth.get(keyOf(english, korean));

  return {
    /** The ones that the game does not have. */
    added,
    find,
    /** Numbers for the texts of one thing, starting from `first` where they are new. */
    from: (first: number) => {
      let next = first;
      return (text: EventText): number => {
        const known = find(text);
        if (known !== undefined) return known;
        const code = next++;
        const korean = text.korean ?? text.english;
        added.push({ code, text: text.english, korean });
        remember(code, text.english, korean);
        return code;
      };
    },
  };
};
export type TextBook = ReturnType<typeof makeTextBook>;

/** Replaces the same word in both languages, such as {count}. */
export const fill = (
  { english, korean }: EventText,
  placeholder: string,
  value: EventText | string,
): EventText => {
  const words = Schema.is(Schema.String)(value) ? { english: value, korean: value } : value;
  return {
    english: english.replaceAll(placeholder, words.english),
    korean: korean?.replaceAll(placeholder, words.korean ?? words.english) ?? null,
  };
};

/** Puts the dates of a run into a text. The words of the game for them differ in each language. */
export const fillPeriod = (
  text: EventText,
  period: { english: string; korean: string },
): EventText => fill(text, PERIOD, period);
