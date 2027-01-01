import type { TelegramUser } from "./telegram-user";

type TelegramWindow = Window & { Telegram?: { WebApp?: { initData?: string; initDataUnsafe?: { user?: TelegramUser } } } };
/** Where Telegram's own script keeps the launch parameters, so a reload still has them. */
const KEPT_BY_TELEGRAM = "__telegram__initParams";

/**
 * Telegram's signed launch data, "" in a plain browser. Telegram puts it in the page address
 * (#tgWebAppData=…), so it is there before the first paint: nothing waits for Telegram's script.
 */
export function launchData(): string {
  if (typeof window === "undefined") return "";
  const address = window.location.hash.slice(1);
  const opened = new URLSearchParams(address.slice(address.indexOf("?") + 1)).get("tgWebAppData");
  if (opened) return opened;
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(KEPT_BY_TELEGRAM) ?? "null") as { tgWebAppData?: unknown } | null;
    if (typeof kept?.tgWebAppData === "string" && kept.tgWebAppData) return kept.tgWebAppData;
  } catch { /* nothing kept */ }
  return (window as TelegramWindow).Telegram?.WebApp?.initData ?? "";
}

/** Who opened the game, read from the launch data; null until Telegram has said. Display only. */
export function launchUser(): TelegramUser | null {
  if (typeof window === "undefined") return null;
  try {
    const user = JSON.parse(new URLSearchParams(launchData()).get("user") ?? "null") as TelegramUser | null;
    if (user && Number.isSafeInteger(user.id)) return user;
  } catch { /* not Telegram's data */ }
  return (window as TelegramWindow).Telegram?.WebApp?.initDataUnsafe?.user ?? null;
}

/** Whether Telegram's script is in: after that, no launch data means a plain browser. */
export const telegramScriptLoaded = () => !!(window as TelegramWindow).Telegram?.WebApp;
