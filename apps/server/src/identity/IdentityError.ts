import { Schema } from "effect";

/** Results of the account service. The client picks its error message from these. */
export const IdentityCode = {
  Ok: 200,
  InvalidUsername: -101,
  InvalidPassword: -102,
  InvalidEmail: -103,
  UsernameTaken: -104,
  EmailTaken: -105,
  WrongCredentials: -106,
  EmailNotSent: -108,
  WrongEmailCode: -109,
  EmailNotVerified: -113,
  /** The client gets a new access token with its refresh token. A guest has none, and would lose their login. */
  AccessTokenExpired: -114,
  /** The client forgets its saved login, even a guest's. Only for a refresh token that stopped working. */
  SessionExpired: -116,
  EmailCodeExpired: -121,
  /** Shown as "please try again later". */
  TooManyRequests: -300,
} as const;

export class IdentityError extends Schema.TaggedError<IdentityError>()("IdentityError", {
  code: Schema.Literals(Object.values(IdentityCode)),
}) {
  get isLimit(): boolean {
    return this.code === IdentityCode.TooManyRequests;
  }

  static readonly of = (name: Exclude<keyof typeof IdentityCode, "Ok">) =>
    new IdentityError({ code: IdentityCode[name] });
}
