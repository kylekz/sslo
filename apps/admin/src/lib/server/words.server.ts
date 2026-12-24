import { Schema } from "effect";
import { gameText } from "./forms.server";

/**
 * A text for the game with the placeholders that it can have. The game would show other words in braces as they are, or
 * stop at them.
 */
export const words = (maximum: number, ...placeholders: ReadonlyArray<string>) => {
  const text = gameText(maximum).check(
    Schema.isNonEmpty(),
    Schema.makeFilter((value) => {
      const rest = placeholders.reduce((left, name) => left.replaceAll(name, ""), value);
      return !/[{}]/.test(rest);
    }),
  );
  return Schema.Struct({ english: text, korean: Schema.NullOr(text) });
};

export const PicturePath = Schema.String.check(Schema.isPattern(/^\/[^?#]+\.png$/i));
