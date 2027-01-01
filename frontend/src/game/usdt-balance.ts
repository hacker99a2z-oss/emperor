import { useSyncExternalStore } from "react";

// USDT balance in micro-units, as the backend saves it.
let micro = 0;
const subs = new Set<() => void>();
export const MIN_WITHDRAW_USDT = 0.02;

/** Replaces the shown balance with the one saved for this player. */
export function setUsdtMicro(next: number) {
  micro = next;
  subs.forEach((f) => f());
}

/** Withdraw needs a typed amount of at least 0.02 USDT. */
export function canWithdraw(input: string): boolean {
  const n = Number(input);
  return input.trim() !== "" && Number.isFinite(n) && n >= MIN_WITHDRAW_USDT;
}

export function useUsdtBalance() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => micro, () => micro) / 1e6;
}
