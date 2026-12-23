import { z } from "zod";

export const gameRequest = z.object({
  class: z.string(),
  method: z.string(),
  params: z.array(z.unknown()),
});

export type GameRequest = z.infer<typeof gameRequest>;

/** A message for one of the client's own listeners, delivered alongside a normal reply. */
export type Invoke = { method: string; params: unknown[] };

export const Code = {
  Ok: 1000,
  /** Always shows an error popup. Many other codes are left to the screen that made the call, which may just hang. */
  Generic: -1000,
  /** The client logs in again and repeats the call. */
  SessionExpired: -3000,
  UnknownCredentials: -3001,
  NicknameTaken: -5000,
  UserNotFound: -5002,
  NoActiveStore: -6050,
  NoActivePass: -15001,
} as const;

export type GameResponse = { code: (typeof Code)[keyof typeof Code]; result: unknown; invoke: Invoke[] };

export type Handler = (params: unknown[]) => GameResponse;

export type Handlers = Record<string, Handler>;

export function ok(result: unknown = null, ...invoke: Invoke[]): GameResponse {
  return { code: Code.Ok, result, invoke };
}

export function fail(code: Exclude<GameResponse["code"], typeof Code.Ok>): GameResponse {
  return { code, result: null, invoke: [] };
}

/** Checks a call's parameters before handling it. */
export function route<Schema extends z.ZodType>(schema: Schema, run: (params: z.output<Schema>) => GameResponse): Handler {
  return (params) => run(schema.parse(params));
}

/** Calls made after login start with the player's account ID and access token. */
export const playerCall = z.tuple([z.number(), z.string().nullable()]).rest(z.unknown());
