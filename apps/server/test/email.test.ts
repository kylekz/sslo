import { assert, it } from "@effect/vitest";
import { Effect, Schedule, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { EmailSender } from "../src/identity/EmailSender.ts";

/** Where docker-compose.yml puts the inbox. */
const MAILPIT = "http://127.0.0.1:8035/api/v1";

const Inbox = Schema.Struct({
  messages: Schema.Array(
    Schema.Struct({
      Subject: Schema.String,
      Snippet: Schema.String,
      From: Schema.Struct({ Address: Schema.String }),
      To: Schema.Array(Schema.Struct({ Address: Schema.String })),
    }),
  ),
});

it.live("sends emails through SES", () =>
  Effect.gen(function* () {
    const to = `${crypto.randomUUID()}@example.com`;
    yield* (yield* EmailSender).send({
      to,
      subject: "비밀번호 Reset",
      text: "Your code is 123456",
    });
    const { messages } = yield* HttpClient.get(`${MAILPIT}/search?query=to:${to}`).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Inbox)),
      Effect.filterOrFail(({ messages }) => messages.length > 0),
      Effect.retry({ schedule: Schedule.spaced("50 millis"), times: 40 }),
    );
    assert.deepStrictEqual(messages, [
      {
        Subject: "비밀번호 Reset",
        Snippet: "Your code is 123456",
        From: { Address: "no-reply@example.com" },
        To: [{ Address: to }],
      },
    ]);
  }).pipe(Effect.provide([EmailSender.layerSes("no-reply@example.com"), FetchHttpClient.layer])),
);
