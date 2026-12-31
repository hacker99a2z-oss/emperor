type TelegramWindow = Window & { Telegram?: { WebApp?: { initData?: string; openTelegramLink?: (url: string) => void } } };

// The Telegram script is loaded everywhere, so its openTelegramLink exists even in a plain
// browser, where it only posts an event nobody hears. Use it only inside Telegram (initData
// is set there); elsewhere open the link in a new tab.
export function openTelegramLink(url: string) {
  const app = (window as TelegramWindow).Telegram?.WebApp;
  if (app?.initData && app.openTelegramLink) app.openTelegramLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
