import { useSyncExternalStore } from "react";

/**
 * Who the player is, once the backend has loaded them. Display only: the plank reads this, and
 * the backend never trusts it — it takes the player from Telegram's signed launch data.
 */
export type Account = { signedIn: boolean; displayName: string | null; avatarUrl: string | null };

let account: Account = { signedIn: false, displayName: null, avatarUrl: null };
const subs = new Set<() => void>();

export function setAccount(next: Account) {
  account = next;
  subs.forEach((f) => f());
}

export function useAccount() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => account, () => account);
}
