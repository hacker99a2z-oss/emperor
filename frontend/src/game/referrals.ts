import { useSyncExternalStore } from "react";
import { DEMO_REFERRALS } from "./demo-referrals";
import { hasBackend } from "./player-api";

/** One invited friend as the Refer page lists them. Display only: the backend decides every payment. */
export type Referral = { name: string; avatar: string | null; balance: number };

/**
 * The live game lists only the friends the backend has on record for this player, none until
 * they load. The example friends are for the preview alone, which has no backend to ask.
 */
export const startingReferrals = (live: boolean): readonly Referral[] => (live ? [] : DEMO_REFERRALS);

let referrals = startingReferrals(hasBackend);
const subs = new Set<() => void>();

export function setReferrals(next: readonly Referral[]) {
  referrals = next;
  subs.forEach((f) => f());
}
export function useReferrals() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => referrals, () => referrals);
}
