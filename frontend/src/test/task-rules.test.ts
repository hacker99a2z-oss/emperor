import { describe, expect, it } from "vitest";
import { milestoneState, canClaimMilestone, membershipOutcome, qualifyingReferrals, referralRewardState, REFERRAL_MILESTONES } from "@/game/task-rules";
describe("Task reward rules", () => {
  it("awards 200 coins for verified membership", () => { expect(membershipOutcome(true, false).coins).toBe(200); });
  it("resets to Join and awards nothing without membership", () => { expect(membershipOutcome(false, false)).toEqual({ coins: 0, state: "join" }); });
  it("does not award a task twice", () => { expect(membershipOutcome(true, true).coins).toBe(0); });
  it("counts only referrals whose balance reached 20 Neno", () => { expect(qualifyingReferrals([{ balance: 19.999 }, { balance: 20 }, { balance: 20.001 }])).toBe(2); });
  it("lets a friend's reward be claimed at a balance of 20, and only once", () => {
    expect(referralRewardState(19.999, false)).toBe("progress");
    expect(referralRewardState(20, false)).toBe("claim");
    expect(referralRewardState(20, true)).toBe("claimed");
    expect(referralRewardState(500, true)).toBe("claimed");
  });
  it("unlocks the 5 token reward at 10 qualifying friends", () => {
    expect(REFERRAL_MILESTONES[0]).toEqual({ goal: 10, reward: 5 });
    expect(canClaimMilestone(9, 10)).toBe(false); expect(canClaimMilestone(10, 10)).toBe(true);
  });
  it("a referral reward is claimed once for life and then stays Claimed", () => {
    expect(milestoneState(0, 10, false)).toBe("locked");
    expect(milestoneState(10, 10, false)).toBe("claim");
    expect(milestoneState(10, 10, true)).toBe("claimed");
    expect(milestoneState(0, 10, true)).toBe("claimed");
  });
});