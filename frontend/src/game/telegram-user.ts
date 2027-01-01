import { useSyncExternalStore } from "react";
import { launchUser, telegramScriptLoaded } from "./telegram-launch";

/** Who Telegram says opened the game. Display only: the backend takes the player from Telegram's signed launch data. */
export type TelegramUser = { id: number; first_name?: string; last_name?: string; photo_url?: string };
const WAIT_MS = 10_000;

// Known from the page address the moment the game opens inside Telegram.
let user: TelegramUser | null = launchUser();
const subs = new Set<() => void>();

export function setTelegramUser(next: TelegramUser | null) {
  user = next;
  subs.forEach((f) => f());
}

/** The user, at once inside Telegram; in a plain browser null once Telegram's script is in and has none. */
export async function whenTelegramUser(): Promise<TelegramUser | null> {
  for (const end = Date.now() + WAIT_MS; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    const found = launchUser();
    if (found) setTelegramUser(found);
    if (found || telegramScriptLoaded()) return found;
  }
  return null;
}

export function useTelegramUser() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => user, () => null);
}
