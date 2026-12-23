import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { Context, Effect, Layer, Option, Schedule, Schema } from "effect";
import { AppConfig } from "../AppConfig.ts";

export type Email = { readonly to: string; readonly subject: string; readonly text: string };

export class EmailError extends Schema.TaggedError<EmailError>()("EmailError", {
  cause: Schema.Defect(),
}) {}

const SEND_TIMEOUT = "10 seconds";

export class EmailSender extends Context.Service<
  EmailSender,
  { readonly send: (email: Email) => Effect.Effect<void, EmailError> }
>()("@sslo/server/identity/EmailSender") {
  /** For development: anyone who can read the log can read the codes. */
  static readonly layerLog = Layer.succeed(EmailSender, {
    send: (email) => Effect.logInfo("Email not sent, because EMAIL_FROM is not set", email),
  });

  /** Region, credentials and address come from the standard AWS environment variables or the machine's role. */
  static readonly layerSes = (from: string) =>
    Layer.effect(
      EmailSender,
      Effect.gen(function* () {
        const client = yield* Effect.acquireRelease(
          Effect.sync(() => new SESv2Client({})),
          (client) => Effect.sync(() => client.destroy()),
        );
        const send = Effect.fn("EmailSender.send")(
          (email: Email) =>
            Effect.tryPromise({
              try: (abortSignal) =>
                client.send(
                  new SendEmailCommand({
                    FromEmailAddress: from,
                    Destination: { ToAddresses: [email.to] },
                    Content: {
                      Simple: {
                        Subject: { Data: email.subject },
                        Body: { Text: { Data: email.text } },
                      },
                    },
                  }),
                  { abortSignal },
                ),
              catch: (cause) => new EmailError({ cause }),
            }),
          // An address that does not answer would otherwise keep the player waiting without an error
          Effect.timeoutOrElse({
            duration: SEND_TIMEOUT,
            orElse: () =>
              Effect.fail(new EmailError({ cause: `no answer from SES in ${SEND_TIMEOUT}` })),
          }),
          Effect.retry({ schedule: Schedule.exponential("200 millis"), times: 2 }),
          Effect.asVoid,
        );
        return EmailSender.of({ send });
      }),
    );

  static readonly layer = Layer.unwrap(
    Effect.map(AppConfig, ({ emailFrom }) =>
      Option.match(emailFrom, { onNone: () => EmailSender.layerLog, onSome: EmailSender.layerSes }),
    ),
  );
}
