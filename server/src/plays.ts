import { z } from "zod";
import { db } from "./db";

export type PlayResult = {
  score: number;
  miss: number;
  good: number;
  perfect: number;
  superPerfect: number;
  maxCombo: number;
};

export function startPlay(accountId: number, musicCode: number, difficulty: number): { id: number; startedAt: number } {
  const row = db
    .query(
      `INSERT INTO plays (accountId, musicCode, difficulty, startedAt)
       VALUES ($accountId, $musicCode, $difficulty, $startedAt) RETURNING id, startedAt`,
    )
    .get({ accountId, musicCode, difficulty, startedAt: Date.now() });
  return z.object({ id: z.number(), startedAt: z.number() }).parse(row);
}

/** Returns false when the play does not exist or was already submitted. */
export function completePlay(accountId: number, id: number, result: PlayResult): boolean {
  const { changes } = db
    .query(
      `UPDATE plays SET completedAt = $completedAt, score = $score, miss = $miss, good = $good, perfect = $perfect,
         superPerfect = $superPerfect, maxCombo = $maxCombo
       WHERE id = $id AND accountId = $accountId AND completedAt IS NULL`,
    )
    .run({ id, accountId, completedAt: Date.now(), ...result });
  return changes === 1;
}
