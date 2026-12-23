import type { Player } from "../players/Players.ts";

/** Every started song costs one. */
export const SONG_COST = 1;

/** Free headphones refill one at a time up to this many. Players can still own more. */
const REFILL_LIMIT = 20;
const REFILL_EVERY_MS = 20 * 60 * 1000;

/** A phone whose clock is a little ahead starts a song just before our clock allows it. */
const CLOCK_DIFFERENCE_MS = 5_000;

type Charge = Pick<Player, "headphones" | "headphoneChargedAt">;

/** What the client also works out by itself: how many headphones have refilled since the last visit. */
export const refill = (
  player: Charge,
  now: Date,
): { readonly gained: number; readonly chargedAt: Date } => {
  const owned = player.headphones;
  const elapsed = now.getTime() + CLOCK_DIFFERENCE_MS - player.headphoneChargedAt.getTime();
  const earned = Math.max(0, Math.floor(elapsed / REFILL_EVERY_MS));
  const gained = Math.min(earned, Math.max(0, REFILL_LIMIT - owned));
  const isFull = owned + gained >= REFILL_LIMIT;
  // Time spent below the limit is kept, so leaving a moment before a refill does not lose it
  const chargedAt = isFull
    ? now
    : new Date(player.headphoneChargedAt.getTime() + gained * REFILL_EVERY_MS);
  return { gained, chargedAt };
};
