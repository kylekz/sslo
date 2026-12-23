import {
  clearSessionCookie,
  readSessionCookie,
  writeSessionCookie,
} from "@/lib/server/cookie.server";
import { sessionMiddleware } from "@/lib/server/middlewares";
import { run } from "@/lib/server/runtime.server";
import { AdminSessions } from "@sslo/auth/AdminSessions";
import { createServerFn } from "@tanstack/react-start";
import { Effect, Schema } from "effect";

export const $fetchAdmin = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(({ context }) => context.getAdmin());

const Credentials = Schema.Struct({
  username: Schema.String.check(Schema.isMaxLength(64)),
  password: Schema.String.check(Schema.isMaxLength(128)),
});

export type SignInResult = "signed_in" | "wrong_credentials" | "not_an_admin" | "too_many_attempts";

export const $signIn = createServerFn({ method: "POST" })
  .validator(Schema.toStandardSchemaV1(Schema.fromFormData(Credentials)))
  .handler(({ data }) =>
    run(
      Effect.flatMap(AdminSessions, (sessions) =>
        sessions.signIn(data.username, data.password),
      ).pipe(
        Effect.map((token): SignInResult => {
          writeSessionCookie(token);
          return "signed_in";
        }),
        Effect.catchTags({
          WrongCredentials: () => Effect.succeed<SignInResult>("wrong_credentials"),
          NotAnAdmin: () => Effect.succeed<SignInResult>("not_an_admin"),
          TooManyAttempts: () => Effect.succeed<SignInResult>("too_many_attempts"),
        }),
      ),
    ),
  );

export const $signOut = createServerFn({ method: "POST" }).handler(async () => {
  const token = readSessionCookie();
  if (token !== undefined) {
    await run(Effect.flatMap(AdminSessions, (sessions) => sessions.signOut(token)));
  }
  clearSessionCookie();
});
