import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/game/player-api", async (real) => ({ ...(await real<typeof import("@/game/player-api")>()), hasBackend: true }));

import { TelegramProfile } from "@/components/TelegramProfile";
import { setAccount } from "@/game/account";
import { setNeno } from "@/game/neno-balance";
import { readLastSeen, showLastSeen } from "@/game/player-sync";
import { launchData, launchUser } from "@/game/telegram-launch";
import { setTelegramUser } from "@/game/telegram-user";

type TelegramWindow = Window & { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { id: number; first_name?: string } } } } };
const openedBy = (user?: { id: number; first_name?: string }) => { (window as TelegramWindow).Telegram = { WebApp: { initDataUnsafe: user ? { user } : {} } }; };
const keep = (id: number, name: string, nenoMilli: number) => window.localStorage.setItem("emperor-player-v1", JSON.stringify({
  user: { id, first_name: name }, player: { name, photoUrl: null, nenoMilli, usdtMicro: 0, coins: 0 },
}));
const balance = () => screen.getByTestId("neno-balance").textContent;

beforeEach(() => { window.localStorage.clear(); window.location.hash = ""; delete (window as TelegramWindow).Telegram; setTelegramUser(null); setNeno(0); setAccount({ signedIn: false, displayName: null, avatarUrl: null }); });
afterEach(cleanup);

it("the live game shows no made-up player or balance before the player's own record is in", () => {
  render(<TelegramProfile />);
  expect(screen.getByTestId("telegram-profile").textContent).toBe("");
  expect(balance()).toBe("");
});

it("opening the game again shows the player's own last name, ID and balance at once", () => {
  keep(7, "Rafi", 12_340);
  showLastSeen();
  render(<TelegramProfile />);
  expect(screen.getByText("Rafi")).toBeInTheDocument();
  expect(screen.getByText("ID: 7")).toBeInTheDocument();
  expect(balance()).toBe("12.340");
});

it("a record kept for somebody else is never left on screen or on the device", async () => {
  keep(7, "Rafi", 12_340);
  openedBy({ id: 8, first_name: "Mina" });
  showLastSeen();
  render(<TelegramProfile />);
  expect(await screen.findByText("ID: 8")).toBeInTheDocument();
  expect(screen.queryByText("Rafi")).not.toBeInTheDocument();
  expect(balance()).toBe("");
  expect(readLastSeen()).toBeNull();
});

it("inside Telegram the player's own name, ID and picture are on screen at once, before Telegram's script or the backend", () => {
  const user = { id: 9, first_name: "Nila", last_name: "Roy", photo_url: "https://t.me/i/nila.jpg" };
  window.location.hash = `#tgWebAppData=${encodeURIComponent(new URLSearchParams({ user: JSON.stringify(user), auth_date: "1", hash: "ab" }).toString())}&tgWebAppVersion=8.0`;
  setTelegramUser(launchUser());
  render(<TelegramProfile />);
  expect(screen.getByText("Nila Roy")).toBeInTheDocument();
  expect(screen.getByText("ID: 9")).toBeInTheDocument();
  expect(screen.getByTestId("player-picture")).toHaveAttribute("src", "https://t.me/i/nila.jpg");
  expect(launchData()).toBe(new URLSearchParams({ user: JSON.stringify(user), auth_date: "1", hash: "ab" }).toString());
});

it("a player without a Telegram picture gets the first letter of their own name, never a stock face", () => {
  keep(7, "Rafi", 12_340);
  showLastSeen();
  render(<TelegramProfile />);
  expect(screen.getByTestId("player-picture").tagName).toBe("SPAN");
  expect(screen.getByTestId("player-picture")).toHaveTextContent("R");
});
