import { useSyncExternalStore } from "react";

// The Neno balance in thousandths so repeated additions never drift; nothing until the saved balance is in.
let milli = 0;
const subs = new Set<() => void>();

const emit = () => subs.forEach((f) => f());

export function addNeno(m: number) {
  milli += m;
  emit();
}

/** Replaces the shown balance with the one saved for this player. */
export function setNeno(m: number) {
  milli = m;
  emit();
}

export function useNenoBalance() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => milli, () => milli) / 1000;
}
