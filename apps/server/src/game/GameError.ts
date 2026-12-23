import { Schema } from "effect";

/**
 * Codes the client understands. Most others are handed to the screen that made the call, which may ignore them and
 * wait forever, so anything unexpected has to use `Generic`, which always shows an error popup.
 */
export const GameCode = {
  Ok: 1000,
  Generic: -1000,
  /** The client logs in again and repeats the call. */
  SessionExpired: -3000,
  /** The client forgets its saved login. */
  UnknownCredentials: -3001,
  LoggedInElsewhere: -3009,
  NicknameTaken: -5000,
  NicknameNotAllowed: -5001,
  /** The client asks for a nickname. */
  PlayerNotNamed: -5002,
} as const;

export type GameCode = (typeof GameCode)[keyof typeof GameCode];

/** An expected refusal. The reason is for our logs, the client only sees the code. */
export class GameError extends Schema.TaggedError<GameError>()("GameError", {
  code: Schema.Int,
  reason: Schema.String,
}) {}
