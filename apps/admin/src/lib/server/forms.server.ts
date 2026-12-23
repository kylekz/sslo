import { Effect, Schema } from "effect";
import type { Reason, Refused } from "./refused.server";
import { type PanelServices, run } from "./runtime.server";

/** Pictures can only be sent in a form, where every other value is a text. */
export const Upload = Schema.instanceOf(File);
export const NumberText = Schema.NumberFromString.check(Schema.isInt32());

export const Code = Schema.Struct({ code: Schema.Int.check(Schema.isInt32()) });

/** The game reads text between angle brackets as formatting. */
export const Name = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(30),
  Schema.isPattern(/^[^<>]*$/),
);

export const bytesOf = async (file: File) => new Uint8Array(await file.arrayBuffer());

/** What happened to a change: it was saved, or why not. */
export type ChangeResult = "saved" | Reason;

/** Runs a change of what players can collect, and answers with the reason if it was refused. */
export const runChange = <A>(
  change: Effect.Effect<A, Refused, PanelServices>,
): Promise<ChangeResult> =>
  run(
    change.pipe(
      Effect.as<ChangeResult>("saved"),
      Effect.catchTag("Refused", ({ reason }) => Effect.succeed<ChangeResult>(reason)),
    ),
  );
