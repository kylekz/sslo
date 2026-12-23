import { z } from "zod";

export const gameRequest = z.object({
  class: z.string(),
  method: z.string(),
  params: z.array(z.unknown()),
});

export type GameRequest = z.infer<typeof gameRequest>;

/** A message for one of the client's own listeners, delivered alongside a normal reply. */
export type Invoke = { method: string; params: unknown[] };

const SUCCESS = 1000;

/** Negative codes are errors. */
export type GameResponse = { code: number; result: unknown; invoke: Invoke[] };

export function ok(result: unknown, ...invoke: Invoke[]): GameResponse {
  return { code: SUCCESS, result, invoke };
}
