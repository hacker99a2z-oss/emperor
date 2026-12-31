// What a finished fight pays, in thousandths of a Neno token like the balance itself.
export const FIGHT_REWARD_TOKENS = 2;
export const AD_MULTIPLIER = 2;

export const fightRewardMilli = (adWatched: boolean) => FIGHT_REWARD_TOKENS * 1000 * (adWatched ? AD_MULTIPLIER : 1);

/** Splits a payout over `count` flying tokens so the parts always add up to exactly the payout. */
export function splitPayout(milli: number, count: number): number[] {
  const each = Math.floor(milli / count);
  return Array.from({ length: count }, (_, i) => i === count - 1 ? milli - each * (count - 1) : each);
}
