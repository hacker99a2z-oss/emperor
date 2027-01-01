import { useSyncExternalStore } from "react";

/** One invited friend as the Refer page lists them. Display only: the backend decides every payment. */
export type Referral = { name: string; avatar: string | null; balance: number };

// Only the friends the backend has on record for this player; nobody until they load.
let referrals: readonly Referral[] = [];
const subs = new Set<() => void>();

export function setReferrals(next: readonly Referral[]) {
  referrals = next;
  subs.forEach((f) => f());
}
export function useReferrals() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => referrals, () => referrals);
}
