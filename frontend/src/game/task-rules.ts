export const CHANNEL_REWARD_COINS = 200;
/** The Task page's chats, in the order it lists them; the backend pays by this position. */
export const TASK_CHATS = ["empire_war_grp", "emperors_grp", "emperors_payment"] as const;
/** What a paid task reward is remembered as: each is paid once for life. */
export const chatClaim = (chat: string) => `chat:${chat}`;
export const friendsClaim = (goal: number) => `friends:${goal}`;
/** A friend counts once their profile balance reaches this many Neno. */
export const REFERRAL_BALANCE_GOAL = 20;
export const REFERRAL_MILESTONES = [
  { goal: 10, reward: 5 },
  { goal: 100, reward: 80 },
  { goal: 500, reward: 400 },
  { goal: 1000, reward: 800 },
] as const;
export function qualifyingReferrals(referrals: readonly { balance: number }[]) {
  return referrals.filter((r) => r.balance >= REFERRAL_BALANCE_GOAL).length;
}
/** One friend's reward: locked below the goal, claimable once at it, never again after. */
export function referralRewardState(balance: number, claimed: boolean) {
  return claimed ? "claimed" as const : balance >= REFERRAL_BALANCE_GOAL ? "claim" as const : "progress" as const;
}
export function canClaimMilestone(count: number, goal: number) { return count >= goal; }
/** A referral reward's button: locked below the goal, claimable once at it, "Claimed" for good after. */
export function milestoneState(count: number, goal: number, claimed: boolean) {
  return claimed ? "claimed" as const : count >= goal ? "claim" as const : "locked" as const;
}
export function membershipOutcome(member: boolean, claimed: boolean) {
  return member && !claimed ? { coins: CHANNEL_REWARD_COINS, state: "claimed" as const } :
    { coins: 0, state: claimed ? "claimed" as const : "join" as const };
}