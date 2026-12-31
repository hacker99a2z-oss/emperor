// The game's money rules. src/test/backend-rules.test.ts keeps them equal to the numbers the app shows.
export const START_COINS = 0;
export const MINING_PLANS = [
  { tokens: 5, minutes: 30, coins: 500 },
  { tokens: 10, minutes: 45, coins: 1000 },
  { tokens: 20, minutes: 60, coins: 2000 },
];
export const BOOST_PLAN = { minutes: 30, coins: 500 };
export const POPS_PER_TOKEN = 100;
export const MINE_STEP_MILLI = 10;
export const FIGHT_REWARD_MILLI = 2000;
export const AD_MULTIPLIER = 2;
/** No fight is over sooner than this after the Fight button. */
export const MIN_FIGHT_MS = 10_000;
/** 1 Neno = 0.01 USDT, so a thousandth of a Neno is 10 millionths of a USDT. */
export const USDT_MICRO_PER_NENO_MILLI = 10;

export const planPops = (plan) => plan.tokens * POPS_PER_TOKEN;
export const popEveryMs = (plan) => (plan.minutes * 60_000) / planPops(plan);
/** The most a plan can have given: never more than the time since it was bought allows. */
export const popsAllowed = (plan, boughtAt, now) =>
  Math.min(planPops(plan), Math.max(0, Math.floor((now - boughtAt) / popEveryMs(plan))));
