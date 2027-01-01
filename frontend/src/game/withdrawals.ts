import { useSyncExternalStore } from "react";

/**
 * pending: sent, no admin has it yet. waiting: an admin has it. paying: approved, the payment is on
 * its way. paid: done (postUrl is its post in the payment channel). rejected: the admin said no.
 */
export type Withdrawal = {
  id: string; micro: number; address: string; at: number;
  status: "pending" | "waiting" | "paying" | "paid" | "rejected";
  postUrl?: string;
};

// The player's own withdrawals as the backend saved them, newest first.
const NONE: Withdrawal[] = [];
let list = NONE;
const subs = new Set<() => void>();

export function setWithdrawals(next: Withdrawal[] | undefined) {
  list = next ?? NONE;
  subs.forEach((f) => f());
}

export function useWithdrawals() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => list, () => NONE);
}

// Dev check: window.__withdrawals(list) shows a history without a backend.
if (import.meta.env.DEV && typeof window !== "undefined") (window as Window & { __withdrawals?: typeof setWithdrawals }).__withdrawals = setWithdrawals;
