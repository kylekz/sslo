import { notFound } from "@tanstack/react-router";
import { Effect, Schema, SchemaGetter } from "effect";
import type { Reason, Refused } from "./refused.server";
import { type PanelServices, run } from "./runtime.server";

/** The content of a file. Files can only be sent in a form, where every other value is a text. */
export const Upload = Schema.File.pipe(
  Schema.decodeTo(Schema.Uint8Array, {
    decode: SchemaGetter.transformEffect((file) => Effect.promise(() => file.bytes())),
    encode: SchemaGetter.forbidden(() => "uploads are only read"),
  }),
);
export const NumberText = Schema.NumberFromString.check(Schema.isInt32());

/** A card in both sizes. The form has fields such as normal[small] for them. */
export const CardFiles = Schema.Struct({ small: Upload, large: Upload });

export const Code = Schema.Struct({ code: Schema.Int.check(Schema.isInt32()) });

/** Without the spaces around it. The game reads text between angle brackets as formatting. */
export const gameText = (maximum: number) =>
  Schema.Trim.check(Schema.isMaxLength(maximum), Schema.isPattern(/^[^<>]*$/));

export const Name = gameText(30).check(Schema.isNonEmpty());

/** Looks something up for a page, which shows that it does not exist if there is no such thing. */
export const runFind = async <A, E>(
  search: Effect.Effect<A | undefined, E, PanelServices>,
): Promise<A> => {
  const found = await run(search);
  if (found === undefined) throw notFound();
  return found;
};

/** What happened to a change: it was saved, or why not. */
export type ChangeResult = "saved" | Reason;

/** Runs a change of the draft, and answers with the reason if it was refused. */
export const runChange = <A>(
  change: Effect.Effect<A, Refused, PanelServices>,
): Promise<ChangeResult> =>
  run(
    change.pipe(
      Effect.as<ChangeResult>("saved"),
      Effect.catchTag("Refused", ({ reason }) => Effect.succeed<ChangeResult>(reason)),
    ),
  );
