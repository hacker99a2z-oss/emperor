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

/** Joining one of the owner's Telegram chats pays this many coins, once per chat for life. */
export const CHANNEL_REWARD_COINS = 200;
/** The Task page's chats, in the order it lists them. */
export const TASK_CHATS = ["empire_war_grp", "emperors_grp", "emperors_payment"];
/** An invited friend counts once their balance holds this many thousandths of a Neno. */
export const REFERRAL_BALANCE_GOAL_MILLI = 20_000;
/** Friends needed, and the Neno paid once for life when that many count. */
export const REFERRAL_MILESTONES = [
  { goal: 10, reward: 5 },
  { goal: 100, reward: 80 },
  { goal: 500, reward: 400 },
  { goal: 1000, reward: 800 },
];
