import { useSyncExternalStore } from "react";

/**
 * What the Task page shows of this player: the rewards already paid and how many invited friends count.
 * Display only — the backend decides every payment from its own record. A new player starts at nothing.
 */
export type TaskProgress = { claimed: readonly string[]; friends: number };

let progress: TaskProgress = { claimed: [], friends: 0 };
const subs = new Set<() => void>();

/** `friends` is left as it was when the backend's answer did not count them. */
export function setTaskProgress(next: { claimed?: readonly string[] | undefined; friends?: number | undefined }) {
  progress = { claimed: next.claimed ?? progress.claimed, friends: next.friends ?? progress.friends };
  subs.forEach((f) => f());
}
/** Without a backend (the preview) a claim is only remembered for this visit and pays nothing. */
export function markClaimed(key: string) {
  if (!progress.claimed.includes(key)) setTaskProgress({ claimed: [...progress.claimed, key] });
}
export function useTaskProgress() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => progress, () => progress);
}
