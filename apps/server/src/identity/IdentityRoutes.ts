import { Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { limitPerMinute } from "../http/RateLimit.ts";
import type { JsonObject } from "../json.ts";
import { IdentityCode, IdentityError } from "./IdentityError.ts";
import { type Membership, Memberships } from "./Memberships.ts";

/**
 * Stands in for Dalcomsoft's account service, which the game calls directly for sign-up and login.
 * The client reads the result from the code in the body, so every reply is an HTTP 200.
 */
const respond = (code: number, data: JsonObject = {}) =>
  HttpServerResponse.jsonUnsafe({ code, message: "", data });

/** The rules the client itself applies, so breaking them means the request did not come from the game. */
const Username = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9]{6,20}$/));
export const NewPassword = Schema.String.check(
  Schema.isPattern(/^[a-zA-Z0-9~`!@#$%^&*()_+=[{\]};:<>|./?,-]{8,20}$/),
);
/** Without the characters that would let one address stand for several, or for one with a name in front. */
const EmailAddress = Schema.String.check(
  Schema.isPattern(/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/),
  Schema.isMaxLength(254),
);

/** Longer ones cannot belong to a member, and would only fill up memory. */
export const Credentials = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(64)),
  pass: Schema.String.check(Schema.isMaxLength(128)),
});

/** Turns a badly formed field into the message the client has for it. */
const parse = <A>(
  schema: Schema.ConstraintDecoder<A>,
  value: string,
  name: Parameters<typeof IdentityError.of>[0],
) => Effect.mapError(Schema.decodeUnknownEffect(schema)(value), () => IdentityError.of(name));

const profile = (member: Membership) => ({
  id: `${member.id}`,
  user_id: member.username,
  email: member.email ?? "",
  birth_year: "",
  gender: 0,
  mailing: false,
  is_linked: member.playerId !== null,
  enable_reward: 0,
});

/** The sign-up screen the client opens next: 0 for the email, 1 for the code, 2 when nothing is left to do. */
const signUpStep = (member: Membership): 0 | 1 | 2 => {
  if (member.email === null) return 0;
  return member.emailVerifiedAt === null ? 1 : 2;
};

/**
 * Ten years. The client only uses this to renew a token early, and doing that while a guest is still deciding would
 * replace the guest's login. It notices a token that has really expired by the reply.
 */
const EXPIRES_IN = 315_360_000;

const bearer = (issued: { readonly access: string; readonly refresh: string }) =>
  respond(IdentityCode.Ok, {
    access_token: issued.access,
    token_type: "bearer",
    expires_in: EXPIRES_IN,
    refresh_token: issued.refresh,
  });

const post = <A, R>(
  path: `/${string}`,
  body: Schema.ConstraintDecoder<A>,
  handle: (body: A) => Effect.Effect<HttpServerResponse.HttpServerResponse, IdentityError, R>,
) =>
  HttpRouter.route(
    "POST",
    path,
    guard(Effect.flatMap(HttpServerRequest.schemaBodyJson(body), handle)),
  );

const guard = <E, R>(handler: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>) =>
  handler.pipe(
    Effect.catchIf(
      (error): error is E & IdentityError => error instanceof IdentityError,
      ({ code }) => Effect.succeed(respond(code)),
      () => Effect.succeed(HttpServerResponse.empty({ status: 400 })),
    ),
  );

const EmailQuery = Schema.Struct({ email: EmailAddress });

export const IdentityRoutes = HttpRouter.addAll(
  Effect.gen(function* () {
    const members = yield* Memberships;
    return [
      post(
        "/account",
        Credentials,
        Effect.fnUntraced(function* ({ id, pass }) {
          const username = yield* parse(Username, id, "InvalidUsername");
          const password = yield* parse(NewPassword, pass, "InvalidPassword");
          yield* members.register(username, password);
          return respond(IdentityCode.Ok);
        }),
      ),
      post(
        "/account/info",
        // The form with a token saves a birthday and newsletter choice, which we have no use for and do not keep
        Schema.Union([
          Schema.Struct({ ...Credentials.fields, email: Schema.String }),
          Schema.Struct({ access_token: Schema.String }),
        ]),
        Effect.fnUntraced(function* (body) {
          if ("access_token" in body) return respond(IdentityCode.Ok);
          const { id, pass, email } = body;
          const address = yield* parse(EmailAddress, email, "InvalidEmail");
          yield* members.setEmail(yield* members.signIn(id, pass), address);
          return respond(IdentityCode.Ok);
        }),
      ),
      post(
        "/account/state",
        Credentials,
        Effect.fnUntraced(function* ({ id, pass }) {
          const member = yield* members.signIn(id, pass);
          return respond(IdentityCode.Ok, { ...profile(member), step: signUpStep(member) });
        }),
      ),
      post(
        "/account/verify",
        Schema.Struct({ email: EmailAddress, code: Schema.String.check(Schema.isMaxLength(6)) }),
        ({ email, code }) => Effect.as(members.verifyEmail(email, code), respond(IdentityCode.Ok)),
      ),
      post(
        "/account/verify/refresh",
        Credentials,
        Effect.fnUntraced(function* ({ id, pass }) {
          yield* members.sendEmailCode(yield* members.signIn(id, pass));
          return respond(IdentityCode.Ok);
        }),
      ),
      // The same address serves both a token refresh and a password login
      post(
        "/token",
        Schema.Union([Schema.Struct({ refresh_token: Schema.String }), Credentials]),
        Effect.fnUntraced(function* (body) {
          if ("refresh_token" in body) return bearer(yield* members.refresh(body.refresh_token));
          const member = yield* members.signIn(body.id, body.pass);
          if (member.emailVerifiedAt === null) return yield* IdentityError.of("EmailNotVerified");
          return bearer(yield* members.issueTokens(member.id));
        }),
      ),
      HttpRouter.route(
        "GET",
        "/user",
        guard(
          Effect.gen(function* () {
            const { access_token } = yield* HttpServerRequest.schemaSearchParams(
              Schema.Struct({ access_token: Schema.String }),
            );
            const member = yield* Effect.flatMap(
              members.findByAccessToken(access_token),
              Effect.fromOption,
            ).pipe(Effect.mapError(() => IdentityError.of("AccessTokenExpired")));
            return respond(IdentityCode.Ok, profile(member));
          }),
        ),
        { redactedParams: ["access_token"] },
      ),
      HttpRouter.route(
        "GET",
        "/find/id",
        guard(
          Effect.gen(function* () {
            const { email } = yield* HttpServerRequest.schemaSearchParams(EmailQuery);
            yield* members.sendUsername(email);
            return respond(IdentityCode.Ok);
          }),
        ),
        { redactedParams: ["email"] },
      ),
      HttpRouter.route(
        "GET",
        "/find/pwd",
        guard(
          Effect.gen(function* () {
            const { email } = yield* HttpServerRequest.schemaSearchParams(EmailQuery);
            yield* members.sendPasswordReset(email);
            return respond(IdentityCode.Ok);
          }),
        ),
        { redactedParams: ["email"] },
      ),
    ];
  }),
  { prefix: "/id" },
).pipe(Layer.provide(limitPerMinute("identity", 60, respond(IdentityCode.TooManyRequests))));
